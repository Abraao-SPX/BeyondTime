/**
 * Configuração dinâmica do Expo (AUD-008 / INFRA-04 / MOB-02):
 * - usesCleartextTraffic fica habilitado APENAS em APP_ENV=development (falso em preview/production).
 * - O app mobile usa a ponte web /mobile-auth sem SDK nativo do Firebase; portanto não injeta
 *   android.googleServicesFile com caminhos locais no manifesto EAS.
 */
module.exports = ({ config }) => {
  const isDevEnv = process.env.APP_ENV === 'development';

  const plugins = (config.plugins || []).map((plugin) => {
    if (Array.isArray(plugin) && plugin[0] === 'expo-build-properties') {
      return [
        'expo-build-properties',
        {
          ...plugin[1],
          android: {
            ...(plugin[1]?.android || {}),
            usesCleartextTraffic: isDevEnv,
          },
        },
      ];
    }
    return plugin;
  });

  const androidConfig = {
    ...(config.android || {}),
  };
  delete androidConfig.googleServicesFile;

  return {
    ...config,
    android: androidConfig,
    plugins,
  };
};
