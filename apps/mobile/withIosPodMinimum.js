const { withPodfile } = require("expo/config-plugins");

// Recent Xcode releases reject older deployment targets, including resource bundles.
module.exports = config => withPodfile(config, mod => {
  const hook = "post_install do |installer|";
  const marker = "# TripSee pod deployment minimum";
  const podfile = mod.modResults;
  if (podfile.contents.includes(marker)) return mod;
  if (!podfile.contents.includes(hook)) throw new Error("Missing CocoaPods post_install hook");
  podfile.contents = podfile.contents.replace(hook, `${hook}
    ${marker}
    minimum = Gem::Version.new(podfile_properties['ios.deploymentTarget'] || '15.1')
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |build|
        version = build.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        next unless version && Gem::Version.correct?(version) && Gem::Version.new(version) < minimum
        build.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = minimum.to_s
      end
    end
`);
  return mod;
});
