package expo.modules.pvetransport

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.Call
import okhttp3.Callback
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.encodeUtf8
import okio.ByteString.Companion.toByteString
import java.io.IOException
import java.security.cert.Certificate
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager

private fun Certificate.fingerprint() = encoded.toByteString().sha256().hex().uppercase()

private class LeafTrust(val expected: String?) : X509TrustManager {
  var observed: String? = null
    private set

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
    val actual = chain.firstOrNull()?.fingerprint() ?: throw CertificateException()
    observed = actual
    if (actual != expected) throw CertificateException()
  }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
    throw CertificateException()
  }

  override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
}

class PveTransportModule : Module() {
  private val sockets = mutableMapOf<String, WebSocket>()
  private val shells = mutableSetOf<WebSocket>()
  private val handler = Handler(Looper.getMainLooper())
  private var serviceContext: Context? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private val heartbeat = object : Runnable {
    private val packet = "2".encodeUtf8()

    override fun run() {
      synchronized(sockets) {
        if (shells.isEmpty()) return
        for (socket in shells) {
          if (!socket.send(packet)) socket.cancel()
        }
        handler.postDelayed(this, 30000)
      }
    }
  }

  private val base = OkHttpClient.Builder()
    .connectTimeout(10, TimeUnit.SECONDS)
    .callTimeout(20, TimeUnit.SECONDS)
    .connectionPool(ConnectionPool(0, 1, TimeUnit.SECONDS))
    .followRedirects(false)
    .followSslRedirects(false)
    .retryOnConnectionFailure(false)
    .build()

  private fun startShellService() {
    if (shells.isEmpty() || serviceContext != null) return
    val context = appContext.reactContext?.applicationContext ?: return
    try {
      ContextCompat.startForegroundService(context, Intent(context, ShellService::class.java))
      serviceContext = context
    } catch (_: IllegalStateException) {
      return
    } catch (_: SecurityException) {
      return
    }
  }

  private fun releaseWakeLock() {
    wakeLock?.release()
    wakeLock = null
  }

  private fun removeSocket(id: String): WebSocket? {
    val socket = sockets.remove(id) ?: return null
    if (shells.remove(socket) && shells.isEmpty()) {
      handler.removeCallbacks(heartbeat)
      releaseWakeLock()
      serviceContext?.let { it.stopService(Intent(it, ShellService::class.java)) }
      serviceContext = null
    }
    return socket
  }

  private fun client(trust: LeafTrust): OkHttpClient {
    val tls = SSLContext.getInstance("TLS")
    tls.init(null, arrayOf(trust), null)
    return base.newBuilder()
      .sslSocketFactory(tls.socketFactory, trust)
      .hostnameVerifier { _, session ->
        trust.expected != null && session.peerCertificates.firstOrNull()?.fingerprint() == trust.expected
      }
      .build()
  }

  override fun definition() = ModuleDefinition {
    Name("PveTransport")
    Events("socket")

    OnActivityEntersBackground {
      synchronized(sockets) {
        val power = serviceContext?.getSystemService(PowerManager::class.java)
        if (power != null && wakeLock == null) {
          wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PVEClient:Shell").apply {
            setReferenceCounted(false)
            acquire(TimeUnit.MINUTES.toMillis(15))
          }
        }
      }
    }
    OnActivityEntersForeground {
      synchronized(sockets) {
        releaseWakeLock()
        startShellService()
      }
    }
    AsyncFunction("fingerprint") { origin: String, promise: Promise ->
      http(origin, null, emptyMap(), null, promise)
    }
    AsyncFunction("request") { url: String, pin: String, headers: Map<String, String>, body: String?, promise: Promise ->
      http(url, pin, headers, body, promise)
    }
    AsyncFunction("open") { id: String, url: String, pin: String, cookie: String ->
      val request = secureRequest(url, "wss") {
        header("Cookie", cookie)
        header("Sec-WebSocket-Protocol", "binary")
      }
      val transport = client(LeafTrust(pin)).newBuilder().apply {
        if (id.startsWith("shell-")) pingInterval(15, TimeUnit.SECONDS)
      }.build()
      synchronized(sockets) {
        removeSocket(id)?.cancel()
        sockets[id] = transport.newWebSocket(request, ConsoleListener(id))
      }
    }
    AsyncFunction("keepShellAlive") { id: String ->
      synchronized(sockets) {
        val socket = sockets[id] ?: throw CodedException("ERR_CONSOLE_DISCONNECTED", "WebSocket disconnected", null)
        if (shells.add(socket) && shells.size == 1) {
          handler.postDelayed(heartbeat, 30000)
          startShellService()
        }
      }
    }
    AsyncFunction("send") { id: String, data: String ->
      val bytes = data.decodeBase64() ?: throw CodedException("ERR_CONSOLE_DATA", "Invalid base64 payload", null)
      if (synchronized(sockets) { sockets[id]?.send(bytes) } != true) {
        throw CodedException("ERR_CONSOLE_DISCONNECTED", "WebSocket disconnected", null)
      }
    }
    AsyncFunction("close") { id: String ->
      synchronized(sockets) { removeSocket(id) }?.cancel()
    }
    OnDestroy {
      synchronized(sockets) {
        sockets.keys.toList().forEach { removeSocket(it)?.cancel() }
      }
      base.dispatcher.cancelAll()
    }
  }

  private fun secureRequest(url: String, scheme: String, configure: Request.Builder.() -> Unit): Request {
    try {
      require(url.startsWith("$scheme://"))
      val request = Request.Builder().url(url).apply(configure).build()
      val endpoint = request.url
      require(endpoint.isHttps && endpoint.username.isEmpty() && endpoint.password.isEmpty() && endpoint.fragment == null)
      return request
    } catch (_: IllegalArgumentException) {
      throw CodedException("ERR_REQUEST", "Invalid PVE request", null)
    }
  }

  private fun http(url: String, pin: String?, headers: Map<String, String>, body: String?, promise: Promise) {
    val request = secureRequest(url, "https") {
      headers.forEach { (k, v) -> header(k, v) }
      if (body != null) post(body.toRequestBody())
    }
    val trust = LeafTrust(pin)
    client(trust).newCall(request).enqueue(object : Callback {
      override fun onFailure(call: Call, e: IOException) {
        val actual = trust.observed
        when {
          actual != null && pin == null -> promise.resolve(actual)
          actual != null && actual != pin -> promise.reject("ERR_CERT_CHANGED", "Certificate mismatch", null)
          else -> promise.reject("ERR_NETWORK", "PVE connection failed", null)
        }
      }

      override fun onResponse(call: Call, response: Response) {
        try {
          response.use {
            promise.resolve(mapOf("status" to it.code, "body" to it.body?.string().orEmpty()))
          }
        } catch (e: IOException) {
          onFailure(call, e)
        }
      }
    })
  }

  private inner class ConsoleListener(private val id: String) : WebSocketListener() {
    private fun emit(socket: WebSocket, type: String, data: String? = null) {
      synchronized(sockets) {
        if (sockets[id] !== socket) return
        if (type == "close" || type == "error") removeSocket(id)
        sendEvent("socket", mapOf("id" to id, "type" to type, "data" to data))
      }
    }

    override fun onOpen(webSocket: WebSocket, response: Response) = emit(webSocket, "open")
    override fun onMessage(webSocket: WebSocket, bytes: ByteString) = emit(webSocket, "data", bytes.base64())
    override fun onMessage(webSocket: WebSocket, text: String) {
      emit(webSocket, "error")
      webSocket.cancel()
    }
    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = emit(webSocket, "error")
    override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
      webSocket.close(1000, null)
      emit(webSocket, "close")
    }
  }
}
