const LumaHushSettings = (() => {
  const defaults = Object.freeze({ enabled: true, darkness: 1, imageBrightness: 90 });
  const modes = ['auto', 'always', 'off'];
  const siteKey = hostname => `site:${hostname}`;

  function sanitize(values, hostname) {
    const mode = values[siteKey(hostname)];
    return {
      enabled: values.enabled !== false,
      darkness: [0, 1, 2].includes(values.darkness) ? values.darkness : defaults.darkness,
      imageBrightness: Number.isInteger(values.imageBrightness)
        && values.imageBrightness >= 70 && values.imageBrightness <= 100
        ? values.imageBrightness : defaults.imageBrightness,
      mode: modes.includes(mode) ? mode : 'auto',
    };
  }

  return {
    siteKey,
    sanitize,
    keys: hostname => [...Object.keys(defaults), siteKey(hostname)],
  };
})();
