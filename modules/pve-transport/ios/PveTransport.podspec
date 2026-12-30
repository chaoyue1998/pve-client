Pod::Spec.new do |s|
  s.name = 'PveTransport'
  s.version = '1.0.0'
  s.summary = 'Certificate-pinned PVE API and console transport'
  s.homepage = 'https://pve.proxmox.com/'
  s.license = { :type => 'GPL-3.0-only', :file => '../../../LICENSE' }
  s.author = 'PVE Client'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
