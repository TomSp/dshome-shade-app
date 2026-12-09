const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) =>
  withAppBuildGradle(config, (config) => {
    config.modResults.contents += `
def shadeReleaseKeystore = System.getenv('DSHOME_RELEASE_KEYSTORE')
if (shadeReleaseKeystore) {
    android {
        signingConfigs {
            release {
                storeFile = file(shadeReleaseKeystore)
                storePassword = System.getenv('DSHOME_RELEASE_STORE_PASSWORD')
                keyAlias = System.getenv('DSHOME_RELEASE_KEY_ALIAS')
                keyPassword = System.getenv('DSHOME_RELEASE_KEY_PASSWORD')
            }
        }
        buildTypes.release.signingConfig = signingConfigs.release
    }
}
`;
    return config;
  });
