interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  ASSETS: AssetsBinding;
  ENABLE_LEGACY_REDIRECT?: string;
  LEGACY_REDIRECT_HOST?: string;
  REDIRECT_TO_URL?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (env.ENABLE_LEGACY_REDIRECT === 'true') {
      const url = new URL(request.url);
      const legacyHost = (env.LEGACY_REDIRECT_HOST || 'newworld.finn199502.workers.dev')
        .trim()
        .toLowerCase();
      const targetBase = (env.REDIRECT_TO_URL || 'https://polaris.finn199502.workers.dev')
        .trim()
        .replace(/\/+$/, '');

      if (legacyHost && url.hostname.toLowerCase() === legacyHost && /^https:\/\//i.test(targetBase)) {
        return Response.redirect(`${targetBase}${url.pathname}${url.search}`, 301);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
