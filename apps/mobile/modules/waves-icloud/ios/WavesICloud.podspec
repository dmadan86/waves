require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json'))) rescue { 'version' => '1.0.0' }

Pod::Spec.new do |s|
  s.name           = 'WavesICloud'
  s.version        = package['version'] || '1.0.0'
  s.summary        = 'Read and write named files in the app iCloud Drive container.'
  s.description    = 'Backs the iCloud backup provider: a flat folder of sealed files in the ubiquity container, with coordinated reads and writes.'
  s.author         = 'Waves'
  s.homepage       = 'https://wavs.co.in'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,mm,swift,hpp,cpp}'
end
