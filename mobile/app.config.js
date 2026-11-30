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

  const customProjectId = (process.env.EXPO_EAS_PROJECT_ID || '').trim();
  const customSlug = (process.env.EXPO_SLUG || '').trim();
  const customOwner = (process.env.EXPO_OWNER || '').trim();

  const nextConfig = {
    ...config,
    ...(customSlug ? { slug: customSlug } : {}),
    ...(customOwner ? { owner: customOwner } : {}),
    android: androidConfig,
    plugins,
  };

  if (customProjectId) {
    nextConfig.extra = {
      ...(config.extra || {}),
      eas: {
        ...((config.extra && config.extra.eas) || {}),
        projectId: customProjectId,
      },
    };
    if (config.updates) {
      nextConfig.updates = {
        ...config.updates,
        url: `https://u.expo.dev/${customProjectId}`,
      };
    }
  }

  return nextConfig;
};
