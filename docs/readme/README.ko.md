# FloatLyric · 내 음악 파일로 원문 가사와 번역 함께 보기

[简体中文](../../README.md) · [繁體中文](README.zh-Hant.md) · [English](../../README.en.md) · [日本語](README.ja.md) · **한국어** · [Tiếng Việt](README.vi.md) · [ไทย](README.th.md) · [Bahasa Indonesia](README.id.md) · [Bahasa Melayu](README.ms.md) · [Filipino](README.fil.md) · [မြန်မာ](README.my.md) · [ខ្មែរ](README.km.md) · [ລາວ](README.lo.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Português](README.pt.md) · [Русский](README.ru.md) · [हिन्दी](README.hi.md) · [Türkçe](README.tr.md) · [فارسی](README.fa.md) · [العربية](README.ar.md)

좋아하는 노래의 원문 가사는 있는데 한국어 번역을 찾기 어려울 때 쓰는 Windows 플레이어입니다. 내 컴퓨터에 있는 음원을 재생하면서 원문과 번역을 나란히 읽거나, 다른 작업을 하는 동안 가사만 작은 창에 띄울 수 있습니다.

[공식 웹사이트](https://zhangmask.github.io/float-lyric/ko/) · [감상 가이드](https://zhangmask.github.io/float-lyric/ko/guide/)

[Windows용 다운로드](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · v0.1.3 · Windows 10/11 x64 · 서명되지 않은 설치 파일

내려받을 수 있는 Windows 설치 파일은 v0.1.3입니다. 18개 화면 언어와 33개 가사 번역 대상, 언어 검색은 현재 소스 코드의 기능으로 이 설치 파일과는 다릅니다.

## 한 곡부터 시작하기

1. **내 음악 불러오기** 사용할 권리가 있는 로컬 오디오 파일을 가져오세요. 감상만 하려면 스트리밍 계정이나 API 키가 필요 없습니다.
2. **기존 싱크 가사 활용하기** 같은 녹음에 맞는 LRC나 SRT가 이미 있다면 그대로 가져오세요. 타임스탬프를 보존합니다.
3. **두 언어 함께 읽기** 기존 번역을 사용하거나 텍스트 번역 서비스를 설정하세요. 결과를 확인하고 떠 있는 가사 창을 열 수 있습니다.

## 일본어 싱크 가사를 그대로 두고 한국어만 덧붙이려면?

같은 음원에 맞춘 LRC를 불러온 다음 가사 텍스트만 번역하세요. 보컬을 다시 인식할 필요가 없습니다. 첫 소절이 맞아도 마지막 후렴이 어긋난다면 공연 버전과 음반 버전이 다른지 확인하세요. 수정한 가사는 LRC, SRT, TXT로 내보낼 수 있습니다.

## 설치 전에 알아둘 점

**음악이나 무료 이용량이 포함되나요?** FloatLyric은 MIT 라이선스의 무료 소프트웨어입니다. 음악·가사·모델·API 키·클라우드 크레딧은 제공하지 않으며 외부 서비스는 별도 비용을 청구할 수 있습니다.

**내 음원이 외부에 전송되나요?** 로컬 재생과 수동 자막 가져오기는 클라우드가 필요 없습니다. v0.1.3은 곡의 정보로 LRCLIB를 검색한 다음 설정한 인식 서비스로 오디오를 보낼 수 있습니다. 번역 서비스에는 가사 텍스트가 전달되므로 실행 전 설정을 확인하세요.

**오프라인으로 사용할 수 있나요?** 로컬 음악과 가져온 자막은 인터넷 없이 사용할 수 있습니다. 오프라인 인식과 번역은 호환 로컬 서비스와 모델을 별도로 설치해야 합니다.

[번역 대상 언어](../Translation-Languages.md) · [API](../API-Verification.md) · [MIT](../../LICENSE) · [문제 신고](https://github.com/zhangmask/float-lyric/issues)
