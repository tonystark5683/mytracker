/**
 * Adds the "Send to band" App Intent (modules/fit3-ble/app-target/SendToBandIntent.swift) to the
 * iOS APP target during prebuild. Shortcuts only discovers App Intents compiled into the app
 * (or an app extension/framework), not into a static CocoaPod like our module (D-063).
 */
const fs = require('fs');
const path = require('path');
const { IOSConfig, withDangerousMod, withXcodeProject } = require('expo/config-plugins');

const FILE = 'SendToBandIntent.swift';

module.exports = function withSendToBandIntent(config) {
  config = withDangerousMod(config, [
    'ios',
    async (c) => {
      const name = IOSConfig.XcodeUtils.getProjectName(c.modRequest.projectRoot);
      const src = path.join(c.modRequest.projectRoot, 'modules', 'fit3-ble', 'app-target', FILE);
      fs.copyFileSync(src, path.join(c.modRequest.platformProjectRoot, name, FILE));
      return c;
    },
  ]);
  return withXcodeProject(config, (c) => {
    const name = IOSConfig.XcodeUtils.getProjectName(c.modRequest.projectRoot);
    const filepath = `${name}/${FILE}`;
    if (!c.modResults.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project: c.modResults });
    }
    return c;
  });
};
