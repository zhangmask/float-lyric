"""Offline regression: the repository README and all native guide entry points."""
from pathlib import Path
from urllib.parse import urlsplit, unquote
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
NAMES = {
    'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', 'en': 'English', 'ja': '日本語',
    'ko': '한국어', 'vi': 'Tiếng Việt', 'th': 'ไทย', 'id': 'Bahasa Indonesia',
    'ms': 'Bahasa Melayu', 'fil': 'Filipino', 'my': 'မြန်မာ', 'km': 'ខ្មែរ',
    'lo': 'ລາວ', 'de': 'Deutsch', 'es': 'Español', 'fr': 'Français',
    'it': 'Italiano', 'pl': 'Polski', 'pt': 'Português', 'ru': 'Русский', 'ar': 'العربية',
}
PATHS = {k: ROOT / ('README.md' if k == 'zh-Hans' else 'README.en.md' if k == 'en'
                  else f'docs/readme/README.{k}.md') for k in NAMES}
RELEASE = 'https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3'
LINK = re.compile(r'\[([^\]\n]+)\]\(([^)\n]+)\)')

class ReadmeLocales(unittest.TestCase):
    def test_default_surface_and_stable_paths(self):
        self.assertFalse(any((ROOT / '.github').glob('README*')))
        self.assertEqual(set((ROOT / 'docs/readme').glob('README.*.md')),
                         set(PATHS.values()) - {PATHS['en'], PATHS['zh-Hans']})

    def test_full_reciprocal_native_navigation(self):
        for lang, file in PATHS.items():
            with self.subTest(lang=lang):
                text = file.read_text(encoding='utf8')
                title, nav, body = text.split('\n\n', 2)
                self.assertTrue(title.startswith('# '))
                self.assertIn(f'**{NAMES[lang]}**', nav)
                dest = {name: (file.parent / href).resolve() for name, href in LINK.findall(nav)}
                self.assertEqual(dest, {name: PATHS[k] for k, name in NAMES.items() if k != lang})
                self.assertIn(RELEASE, body)
                self.assertIn('LRC', body)
                self.assertIn('SRT', body)
                self.assertIn('Windows', body)
                self.assertGreaterEqual(body.count('\n## '), 2)
                self.assertNotIn('\ufffd', body)

    def test_every_file_and_image_resolves(self):
        for f in PATHS.values():
            for _, url in LINK.findall(f.read_text(encoding='utf8')):
                with self.subTest(file=f.name, url=url):
                    u = urlsplit(url)
                    if u.scheme:
                        self.assertEqual(u.scheme, 'https')
                    elif u.path:
                        target = (f.parent / unquote(u.path)).resolve()
                        self.assertTrue(target.is_relative_to(ROOT))
                        self.assertTrue(target.is_file(), str(target))

    def test_target_only_and_rtl(self):
        for lang, marker in {'my':'မြန်မာလိုမီနူး', 'km':'មិនមានម៉ឺនុយជាភាសាខ្មែរទេ',
                             'lo':'ບໍ່ແມ່ນພາສາຂອງເມນູ'}.items():
            self.assertIn(marker, PATHS[lang].read_text(encoding='utf8'))
        self.assertIn('<div dir="rtl">', PATHS['ar'].read_text(encoding='utf8'))

if __name__ == '__main__':
    unittest.main()
