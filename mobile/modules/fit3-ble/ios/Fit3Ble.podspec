Pod::Spec.new do |s|
  s.name           = 'Fit3Ble'
  s.version        = '1.0.0'
  s.summary        = 'Bluetooth LE transport for the Galaxy Fit3 (MyTracker)'
  s.description    = 'Scans, connects and moves raw bytes to and from a Samsung Galaxy Fit3. Protocol logic lives in TypeScript.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreBluetooth', 'CallKit', 'AVFoundation', 'MediaPlayer'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
