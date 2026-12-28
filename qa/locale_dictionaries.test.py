"""Static exact coverage / placeholder contract across all interface dictionaries."""
import collections,json,pathlib,re
ROOT=pathlib.Path(__file__).resolve().parents[1]
catalog={'en','zh-Hant','ar','es','pt','de','pl','ru','it','fr','ja','ko','id','vi','th','ms','fil'}
files={f.stem:f for f in (ROOT/'src/lib/locales').glob('*.json')}
assert set(files)==catalog,(set(files),catalog)
source=json.loads(files['en'].read_text(encoding='utf-8'))
def placeholders(s):return collections.Counter(re.findall(r'\{\d+\}',s))
for locale,f in files.items():
 d=json.loads(f.read_text(encoding='utf-8'))
 assert set(d)==set(source),(locale,set(source)-set(d),set(d)-set(source))
 for key,value in d.items():
  assert isinstance(value,str) and value.strip(),(locale,key)
  assert placeholders(value)==placeholders(key),(locale,key,value)
  if locale not in ['zh-Hant','ja','ko']:
   assert not re.search(r'[\u3400-\u9fff]',value),(locale,key,value)
used=set()
for f in [*ROOT.glob('src/components/*.tsx'),ROOT/'src/App.tsx',ROOT/'src/lib/i18n.ts',ROOT/'src/lib/api.ts',ROOT/'src/lib/dataApi.ts']:
 for match in re.finditer(r'\bt\(("(?:[^"\\]|\\.)*"|\'(?:[^\'\\]|\\.)*\')',f.read_text()):
  raw=match.group(1);key=json.loads(raw) if raw.startswith('"') else raw[1:-1]
  used.add(key)
assert not used-set(source),used-set(source)
print(f'{len(source)} messages × {len(files)} translated dictionaries + zh-Hans source; {len(used)} directly used static t keys, exact placeholders, no missing keys')
