import CryptoKit
import ExpoModulesCore
import Foundation
import UIKit

private let transportQueue = DispatchQueue(label: "pve.transport")
private let callbacks: OperationQueue = {
  let queue = OperationQueue()
  queue.maxConcurrentOperationCount = 1
  queue.underlyingQueue = transportQueue
  return queue
}()

private func endpoint(_ address: String, scheme: String) -> URL? {
  guard let url = URL(string: address), url.scheme == scheme, url.host?.isEmpty == false,
        url.user == nil, url.password == nil, url.fragment == nil else { return nil }
  return url
}

private final class TransportDelegate: NSObject, URLSessionWebSocketDelegate, @unchecked Sendable {
  let host: String
  let pin: String?
  private(set) var fingerprint: String?
  var emit: ((String, String?) -> Void)?

  init(url: URL, pin: String?) {
    self.host = url.host(percentEncoded: false) ?? ""
    self.pin = pin
  }

  func session(console: Bool = false) -> URLSession {
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.urlCredentialStorage = nil
    config.httpCookieStorage = nil
    config.httpShouldSetCookies = false
    config.timeoutIntervalForRequest = 15
    if !console { config.timeoutIntervalForResource = 30 }
    return URLSession(configuration: config, delegate: self, delegateQueue: callbacks)
  }

  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                  completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    let space = challenge.protectionSpace
    let brackets = CharacterSet(charactersIn: "[]")
    guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust,
          space.host.trimmingCharacters(in: brackets).lowercased() == host.trimmingCharacters(in: brackets).lowercased(),
          let trust = space.serverTrust,
          let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
          let leaf = chain.first else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }

    let der = SecCertificateCopyData(leaf) as Data
    let digest = SHA256.hash(data: der).map { String(format: "%02X", $0) }.joined()
    fingerprint = digest
    guard pin == digest else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }
    completionHandler(.useCredential, URLCredential(trust: trust))
  }

  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }

  func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask,
                  didOpenWithProtocol selected: String?) {
    guard fingerprint == pin else {
      emit?("error", nil)
      return
    }
    emit?("open", nil)
    receive(task)
  }

  func urlSession(_ session: URLSession, webSocketTask task: URLSessionWebSocketTask,
                  didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
    emit?("close", nil)
  }

  private func receive(_ task: URLSessionWebSocketTask) {
    task.receive { [weak self] result in
      guard let self else { return }
      guard case .success(.data(let bytes)) = result else {
        self.emit?(task.closeCode == .normalClosure ? "close" : "error", nil)
        return
      }
      self.emit?("data", bytes.base64EncodedString())
      self.receive(task)
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    emit?(error == nil ? "close" : "error", nil)
  }
}

public final class PveTransportModule: Module {
  private var sockets: [String: (session: URLSession, task: URLSessionWebSocketTask)] = [:]
  private var heartbeats: [String: DispatchSourceTimer] = [:]
  private var probes: [String: DispatchWorkItem] = [:]
  private var requests = Set<URLSession>()
  @MainActor private var backgroundTask = UIBackgroundTaskIdentifier.invalid

  public func definition() -> ModuleDefinition {
    Name("PveTransport")
    Events("socket")

    OnAppEntersBackground {
      transportQueue.async {
        for id in self.heartbeats.keys {
          self.probes.removeValue(forKey: id)?.cancel()
          self.heartbeat(id)
        }
      }
    }

    OnAppEntersForeground {
      transportQueue.async {
        self.updateBackgroundTask()
        for id in self.heartbeats.keys {
          self.heartbeat(id, verify: true)
        }
      }
    }

    AsyncFunction("fingerprint") { (origin: String, promise: Promise) in
      self.http(origin, pin: nil, headers: [:], body: nil, promise: promise)
    }.runOnQueue(transportQueue)

    AsyncFunction("request") { (address: String, pin: String, headers: [String: String],
                                body: String?, promise: Promise) in
      self.http(address, pin: pin, headers: headers, body: body, promise: promise)
    }.runOnQueue(transportQueue)

    AsyncFunction("open") { [self] (id: String, address: String, pin: String, cookie: String, promise: Promise) in
      guard let url = endpoint(address, scheme: "wss") else {
        return promise.reject("ERR_CONSOLE_ADDRESS", "Invalid WebSocket URL")
      }
      self.close(id)
      var request = URLRequest(url: url, timeoutInterval: 15)
      request.setValue(cookie, forHTTPHeaderField: "Cookie")
      request.setValue("binary", forHTTPHeaderField: "Sec-WebSocket-Protocol")
      let delegate = TransportDelegate(url: url, pin: pin)
      let session = delegate.session(console: true)
      let task = session.webSocketTask(with: request)
      task.maximumMessageSize = 32 * 1024 * 1024
      delegate.emit = { [weak self, weak task] type, data in
        guard let self, let task, self.sockets[id]?.task === task else { return }
        if type == "open" && !id.hasPrefix("shell-") { self.startHeartbeat(id) }
        if type == "close" || type == "error" { self.close(id) }
        self.sendEvent("socket", ["id": id, "type": type, "data": data])
      }
      self.sockets[id] = (session, task)
      self.updateBackgroundTask()
      task.resume()
      promise.resolve()
    }.runOnQueue(transportQueue)

    AsyncFunction("keepShellAlive") { [self] (id: String, promise: Promise) in
      guard id.hasPrefix("shell-"), self.sockets[id] != nil else {
        return promise.reject("ERR_CONSOLE_DISCONNECTED", "WebSocket disconnected")
      }
      self.startHeartbeat(id)
      promise.resolve()
    }.runOnQueue(transportQueue)

    AsyncFunction("send") { (id: String, data: String, promise: Promise) in
      guard let task = self.sockets[id]?.task, let bytes = Data(base64Encoded: data) else {
        return promise.reject("ERR_CONSOLE_SEND", "WebSocket send failed")
      }
      task.send(.data(bytes)) { error in
        if error == nil { promise.resolve() }
        else { promise.reject("ERR_CONSOLE_DISCONNECTED", "WebSocket disconnected") }
      }
    }.runOnQueue(transportQueue)

    AsyncFunction("close") { (id: String) in
      self.close(id)
    }.runOnQueue(transportQueue)

    OnDestroy {
      transportQueue.async {
        for id in self.sockets.keys { self.close(id) }
        for request in self.requests { request.invalidateAndCancel() }
        self.requests.removeAll()
      }
    }
  }

  private func http(_ address: String, pin: String?, headers: [String: String], body: String?, promise: Promise) {
    guard let url = endpoint(address, scheme: "https") else {
      return promise.reject("ERR_REQUEST", "Invalid PVE request")
    }
    var request = URLRequest(url: url)
    request.httpMethod = body == nil ? "GET" : "POST"
    request.allHTTPHeaderFields = headers
    request.httpBody = body?.data(using: .utf8)
    let delegate = TransportDelegate(url: url, pin: pin)
    let session = delegate.session()
    requests.insert(session)
    session.dataTask(with: request) { [weak self] data, response, error in
      session.finishTasksAndInvalidate()
      self?.requests.remove(session)
      guard let digest = delegate.fingerprint else {
        return promise.reject("ERR_FINGERPRINT", "Certificate unavailable")
      }
      guard let pin else { return promise.resolve(digest) }
      guard digest == pin else {
        return promise.reject("ERR_CERT_CHANGED", "Certificate mismatch")
      }
      guard error == nil, let response = response as? HTTPURLResponse, let data else {
        return promise.reject("ERR_NETWORK", "PVE connection failed")
      }
      promise.resolve(["status": response.statusCode, "body": String(decoding: data, as: UTF8.self)])
    }.resume()
  }

  private func startHeartbeat(_ id: String) {
    guard heartbeats[id] == nil else { return }
    let timer = DispatchSource.makeTimerSource(queue: transportQueue)
    timer.schedule(deadline: .now() + 30, repeating: 30)
    timer.setEventHandler { [weak self] in self?.heartbeat(id) }
    heartbeats[id] = timer
    timer.activate()
  }

  private func heartbeat(_ id: String, verify: Bool = false) {
    guard let task = sockets[id]?.task else { return }
    let fail: @Sendable () -> Void = { [weak self, weak task] in
      guard let self, let task, self.sockets[id]?.task === task else { return }
      self.close(id)
      self.sendEvent("socket", ["id": id, "type": "error"])
    }
    if id.hasPrefix("shell-") {
      task.send(.data(Data("2".utf8))) { error in
        if error != nil { transportQueue.async(execute: fail) }
      }
    } else if !verify {
      task.sendPing { error in
        if error != nil { transportQueue.async(execute: fail) }
      }
    }
    guard verify else { return }
    let timeout = DispatchWorkItem(block: fail)
    probes.updateValue(timeout, forKey: id)?.cancel()
    transportQueue.asyncAfter(deadline: .now() + 10, execute: timeout)
    task.sendPing { [weak self] error in
      transportQueue.async { [weak self] in
        guard let self, self.probes[id] === timeout else { return }
        self.probes.removeValue(forKey: id)?.cancel()
        if error != nil { fail() }
      }
    }
  }

  private func updateBackgroundTask() {
    let hasSocket = !sockets.isEmpty
    DispatchQueue.main.async { [self] in
      guard hasSocket else {
        endBackgroundTask()
        return
      }
      guard backgroundTask == .invalid else { return }
      backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "PVE session") { [weak self] in
        self?.endBackgroundTask()
      }
    }
  }

  @MainActor private func endBackgroundTask() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }

  private func close(_ id: String) {
    guard let socket = sockets.removeValue(forKey: id) else { return }
    heartbeats.removeValue(forKey: id)?.cancel()
    probes.removeValue(forKey: id)?.cancel()
    updateBackgroundTask()
    socket.task.cancel(with: .goingAway, reason: nil)
    socket.session.invalidateAndCancel()
  }
}
