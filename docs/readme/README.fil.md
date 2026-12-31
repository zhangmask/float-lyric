# FloatLyric: basahin ang orihinal na liriko at salin habang nakikinig

[简体中文](../../README.md) · [繁體中文](README.zh-Hant.md) · [English](../../README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Tiếng Việt](README.vi.md) · [ไทย](README.th.md) · [Bahasa Indonesia](README.id.md) · [Bahasa Melayu](README.ms.md) · **Filipino** · [မြန်မာ](README.my.md) · [ខ្មែរ](README.km.md) · [ລາວ](README.lo.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Português](README.pt.md) · [Русский](README.ru.md) · [हिन्दी](README.hi.md) · [Türkçe](README.tr.md) · [فارسی](README.fa.md) · [العربية](README.ar.md)

May kopya ka na ng kantang gusto mo, pero walang makitang salin sa Filipino? Patugtugin ang file sa FloatLyric at sundan ang bawat linya kasama ang salin nito. Puwedeng iwan ang mga liriko sa isang maliit na lumulutang na window habang may ginagawa kang iba.

[Opisyal na website](https://zhangmask.github.io/float-lyric/fil/) · [Gabay](https://zhangmask.github.io/float-lyric/fil/guide/)

[I-download para sa Windows](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · v0.1.3 · Windows 10/11 x64 · installer na walang digital signature

Ang puwedeng i-download na Windows installer ay v0.1.3. Nasa kasalukuyang source code ang paghahanap sa 18 wika ng interface at ang 33 pagpipilian para sa wika ng salin; hindi ito paglalarawan ng lumang installer.

## Magsimula sa isang recording.

1. **Idagdag ang audio file** Mag-import ng lokal na recording na may pahintulot kang gamitin. Kung makikinig ka lang, hindi kailangan ng streaming account, API key o lyrics file.
2. **Hanapin ang katugmang lyrics** Kung may LRC o SRT ka nang naka-time para sa mismong recording, i-import ito. Gamitin ang kasalukuyang timestamps sa halip na ulitin ang audio transcription.
3. **Basahin ang lyrics at salin** Gamitin ang salin na mayroon ka o mag-set up ng text translation service. Suriin ang bawat linya sa editor at buksan ang lyrics window na nananatili sa ibabaw ng ibang window.

## May oras na ang mga linya. Paano ko idaragdag ang salin?

I-import ang LRC o SRT na ginawa para sa mismong recording. Piliin ang Filipino bilang wika ng salin at ipasalin ang teksto; hindi na kailangang ipasuri ulit ang boses. Pakinggan pati ang huling koro. Kung ibang pagtatanghal ang pinagmulan ng mga liriko, hindi sapat na iusog lang ang lahat ng linya. Maaaring i-export sa LRC, SRT o TXT.

## Bago mag-install

**May kasama bang musika o libreng API credits?** Wala. Magdala ng sarili mong recordings at lyrics. Libreng software ang FloatLyric sa ilalim ng lisensiyang MIT. Maaaring may hiwalay na singil ang cloud services; walang kasamang bayad na subscription o sponsored na allowance.

**Saan napupunta ang audio ko?** Hindi kailangan ng cloud processing sa lokal na pag-play at manual na pag-import ng lyrics. Sa cloud transcription, natatanggap ng napiling serbisyo ang recording; sa cloud text translation, teksto ang natatanggap. Maaaring maghanap ang v0.1.3 sa LRCLIB gamit ang metadata ng kanta at saka gumamit ng naka-set na transcription service. Suriin muna ang settings.

**Puwede bang offline?** Lokal na gumagana ang pag-play at naka-import na lyrics. Para sa offline transcription at translation, kailangan ng compatible na local services at models na hiwalay na ini-install. Nasa credential store ng operating system ang mga API key ng cloud services.

[Mga wika ng salin](../Translation-Languages.md) · [API](../API-Verification.md) · [MIT](../../LICENSE) · [Mag-ulat ng problema](https://github.com/zhangmask/float-lyric/issues)
