import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

// In-memory Web Storage & window mock for browser-targeted pure modules
function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (key) => (store.has(String(key)) ? store.get(String(key)) : null),
    setItem: (key, value) => {
      store.set(String(key), String(value));
    },
    removeItem: (key) => {
      store.delete(String(key));
    },
    clear: () => {
      store.clear();
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    }
  };
}

const memLocal = createMemoryStorage();
const memSession = createMemoryStorage();
const eventTarget = new EventTarget();

globalThis.window = {
  localStorage: memLocal,
  sessionStorage: memSession,
  location: { protocol: 'https:', hostname: 'polaris.local' },
  addEventListener: eventTarget.addEventListener.bind(eventTarget),
  removeEventListener: eventTarget.removeEventListener.bind(eventTarget),
  dispatchEvent: eventTarget.dispatchEvent.bind(eventTarget)
};
globalThis.localStorage = memLocal;
globalThis.sessionStorage = memSession;

// Zero-dependency loader hooks for @/ alias, extensionless .ts imports, and Capacitor stubs
const CAPACITOR_STUBS = {
  '@capacitor/core': 'export const Capacitor = { isNativePlatform: () => false, getPlatform: () => "web" }; export const CapacitorHttp = { get: async () => ({ status: 0, data: null }) };',
  '@capacitor/app': 'export const App = { addListener: async () => ({ remove: async () => {} }), getLaunchUrl: async () => null };',
  '@capacitor/app-launcher': 'export const AppLauncher = { canOpenUrl: async () => ({ value: false }), openUrl: async () => ({ completed: false }) };',
  '@capacitor/browser': 'export const Browser = { open: async () => {} };',
  '@capacitor/haptics': 'export const Haptics = { impact: async () => {}, selectionChanged: async () => {}, notification: async () => {} }; export const ImpactStyle = { Light: "LIGHT", Medium: "MEDIUM", Heavy: "HEAVY" }; export const NotificationType = { Success: "SUCCESS", Warning: "WARNING", Error: "ERROR" };',
  '@capacitor/local-notifications': 'export const LocalNotifications = { checkPermissions: async () => ({ display: "denied" }), requestPermissions: async () => ({ display: "denied" }), schedule: async () => {}, addListener: async () => ({ remove: async () => {} }) };',
  '@capacitor/status-bar': 'export const StatusBar = { setStyle: async () => {} }; export const Style = { Dark: "DARK", Light: "LIGHT", Default: "DEFAULT" };'
};

function resolveTsFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, 'index.ts')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in CAPACITOR_STUBS) {
      return {
        url: `data:text/javascript;base64,${Buffer.from(CAPACITOR_STUBS[specifier]).toString('base64')}`,
        shortCircuit: true
      };
    }
    if (specifier.startsWith('@/')) {
      const target = resolveTsFile(path.join(SRC_DIR, specifier.slice(2)));
      if (target) return { url: target, shortCircuit: true };
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = resolveTsFile(path.resolve(parentDir, specifier));
      if (target) return { url: target, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});

const { compareVersions, isPrereleaseVersion, isVersionUpdatePending } = await import(
  '@/lib/mirror'
);
const { cleanReleaseNotesText } = await import('@/lib/githubReleases');
const { parseCustomSourcePayload } = await import('@/lib/altsource');
const {
  exportBackupJson,
  getFavorites,
  getGitHubToken,
  importBackupJson,
  setGitHubToken,
  toggleFavorite,
  toggleFavoriteTrackingPaused
} = await import('@/lib/storage');

beforeEach(() => {
  memLocal.clear();
  memSession.clear();
});

describe('1. 版本号比对与预发布防误催更', () => {
  it('1.2 与 1.2.0 / v1.2.0 视为同版本', () => {
    assert.equal(compareVersions('1.2', '1.2.0'), 'current');
    assert.equal(compareVersions('v1.2.0', '1.2'), 'current');
    assert.equal(compareVersions('1.2.0', '1.2.1'), 'update');
    assert.equal(compareVersions('1.2.1', '1.2.0'), 'current');
  });

  it('准确识别预发布版特征且不误伤正式版', () => {
    for (const v of [
      'nightly',
      '1.2.0-alpha.1',
      '2.0.0-beta2',
      'v3.1.0-rc.1',
      '1.0.0-canary',
      'dev-20261225',
      '0.9.0-pre.2',
      '1.2.0rc1'
    ]) {
      assert.equal(isPrereleaseVersion(v), true, `expected prerelease: ${v}`);
    }
    for (const v of ['1.2.0', 'v1.19.1', '2026.12.25', '3.0', 'presto-1.0']) {
      assert.equal(isPrereleaseVersion(v), false, `expected stable: ${v}`);
    }
  });

  it('正式版用户不因上游预发布版误报可更新', () => {
    assert.equal(compareVersions('1.2.0', '1.3.0-beta.1'), 'current');
    assert.equal(compareVersions('1.2.0', '2.0.0-nightly'), 'current');
    assert.equal(isVersionUpdatePending('1.2.0', '1.3.0-rc.1'), false);
    // 预发布版升级到同号正式版应提示更新
    assert.equal(compareVersions('1.2.0-beta.1', '1.2.0'), 'update');
    assert.equal(isVersionUpdatePending('1.2.0-beta.1', '1.2.0'), true);
    // 跳过版本生效
    assert.equal(isVersionUpdatePending('1.2.0', '1.3.0', '1.3.0'), false);
  });
});

describe('2. 更新日志 HTML 标签与实体清洗', () => {
  it('剥离注释与 HTML 标签、解码常见实体并折叠多余空行', () => {
    const raw = [
      '<!-- auto generated note -->',
      '<details><summary>更新明细</summary>',
      '<p>修复&nbsp;Safari &amp; WebView &lt;bug&gt; &quot;flash&quot; &#39;ok&#39;</p>',
      '<br/>',
      '',
      '',
      '',
      '- **重点**：新增 `v0.4.3` 防呆闸门',
      '</details>'
    ].join('\n');

    const cleaned = cleanReleaseNotesText(raw);
    assert.equal(cleaned.includes('<!--'), false);
    assert.equal(cleaned.includes('<details>'), false);
    assert.equal(cleaned.includes('<summary>'), false);
    assert.equal(cleaned.includes('<p>'), false);
    assert.equal(cleaned.includes('&nbsp;'), false);
    assert.equal(cleaned.includes('Safari & WebView <bug> "flash" \'ok\''), true);
    assert.equal(cleaned.includes('更新明细'), true);
    assert.equal(cleaned.includes('- **重点**：新增 `v0.4.3` 防呆闸门'), true);
    assert.equal(/\n{3,}/.test(cleaned), false);
  });
});

describe('3. 自定义源解析（AltSource / Polaris JSON / APK / 容错）', () => {
  it('解析 AltSource JSON 并识别 .ipa 直链', () => {
    const res = parseCustomSourcePayload(
      {
        name: 'Test AltSource',
        apps: [
          {
            name: 'DemoIPA',
            bundleIdentifier: 'com.example.demo',
            developerName: 'capbeard',
            version: '1.2.3',
            downloadURL: 'https://github.com/capbeard/demo/releases/download/v1.2.3/Demo.ipa',
            subtitle: '测试应用'
          }
        ]
      },
      'https://example.com/apps.json',
      'ios'
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.sourceName, 'Test AltSource');
      assert.equal(res.apps.length, 1);
      assert.equal(res.apps[0].platform, 'ios');
      assert.equal(res.apps[0].channels[0].action, 'ipa');
    }
  });

  it('解析 Polaris JSON items 并识别 Android .apk', () => {
    const res = parseCustomSourcePayload(
      {
        name: 'Polaris Feed',
        items: [
          {
            canonicalId: 'android:org.demo.app',
            name: 'DemoAPK',
            channels: [
              {
                url: 'https://github.com/org/demo/releases/download/v2.0.0/demo-arm64-v8a.apk',
                version: '2.0.0'
              }
            ],
            summary: '安卓测试包'
          }
        ]
      },
      'https://example.com/polaris.json',
      'ios'
    );
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.apps.length, 1);
      assert.equal(res.apps[0].platform, 'android');
      assert.equal(res.apps[0].channels[0].action, 'apk');
    }
  });

  it('对非法 JSON 与未知结构安全返回 ok: false', () => {
    const badJson = parseCustomSourcePayload('{not valid json', 'https://example.com/bad.json');
    assert.equal(badJson.ok, false);
    if (!badJson.ok) assert.equal(badJson.errorType, 'format');

    const unknownObj = parseCustomSourcePayload({ hello: 'world' }, 'https://example.com/x.json');
    assert.equal(unknownObj.ok, false);
    if (!unknownObj.ok) assert.equal(unknownObj.errorType, 'format');
  });
});

describe('4. 备份导入导出（保留既有数据、trackingPaused 兼容、不含 Token）', () => {
  it('导出 v4 备份保留 trackingPaused 且绝不包含 GitHub Token', () => {
    setGitHubToken('ghp_TEST_FAKE_SECRET_123456');
    assert.equal(getGitHubToken(), 'ghp_TEST_FAKE_SECRET_123456');

    toggleFavorite({
      type: 'app',
      id: 'ios:com.example.pause',
      canonicalId: 'ios:com.example.pause',
      trackedVersion: '1.0.0',
      snapshot: {
        name: 'PauseApp',
        summary: '暂停追踪测试',
        version: '1.0.0',
        url: 'https://github.com/example/pause/releases/download/v1.0.0/Pause.ipa',
        repoUrl: 'https://github.com/example/pause'
      }
    });
    const paused = toggleFavoriteTrackingPaused('ios:com.example.pause');
    assert.equal(paused, true);

    const backup = exportBackupJson();
    const raw = JSON.stringify(backup);
    assert.equal(backup.version, 4);
    assert.equal(raw.includes('ghp_TEST_FAKE_SECRET_123456'), false);
    assert.equal(backup.favorites[0]?.trackingPaused, true);

    // 清空后导入恢复 trackingPaused
    memLocal.clear();
    const imported = importBackupJson(raw);
    assert.equal(imported.ok, true);
    assert.equal(imported.favoritesCount, 1);
    const restored = getFavorites();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].trackingPaused, true);
  });

  it('导入非法 JSON、不支持版本或局部备份时不丢失既有收藏', () => {
    toggleFavorite({
      type: 'app',
      id: 'ios:com.example.keep',
      canonicalId: 'ios:com.example.keep',
      trackedVersion: '2.0.0',
      snapshot: {
        name: 'KeepApp',
        summary: '保留测试',
        version: '2.0.0',
        url: 'https://github.com/example/keep/releases/download/v2.0.0/Keep.ipa'
      }
    });

    const bad = importBackupJson('not-json');
    assert.equal(bad.ok, false);
    assert.equal(getFavorites().length, 1);

    const unsupported = importBackupJson(JSON.stringify({ version: 99, favorites: [] }));
    assert.equal(unsupported.ok, false);
    assert.equal(getFavorites().length, 1);

    // 缺少 favorites 字段的局部备份不应清空现有收藏
    const partial = importBackupJson(JSON.stringify({ version: 4, prefs: { theme: 'dark' } }));
    assert.equal(partial.ok, true);
    assert.equal(getFavorites().length, 1);
    assert.equal(getFavorites()[0].canonicalId, 'ios:com.example.keep');
  });
});
