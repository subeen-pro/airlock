# Airlock 제출 가이드 (한국어)

**마감: 2026-12-01(화) 오전 7:00 한국시간** (= 11/30 14:00 PT)
제출물: GitHub 공개 레포 + 유튜브 영상(3분 이내, 영어 자막) + 영어 설명문 + 호스팅 URL

전체 소요 시간은 대략 2시간이에요. 명령어는 전부 `airlock` 폴더 안에서 실행하세요.

---

## 1. 준비 (5분)
- 데스크톱 **Chrome 139 이상**
- **Node.js 18 이상**: https://nodejs.org 에서 LTS 설치 후 터미널에서 `node -v`로 확인
- zip을 풀고 터미널(Windows는 PowerShell)에서 `cd airlock`

## 2. 자동 설정 (15분)
```bash
npm run setup
```
스크립트가 순서대로 진행해요:
1. Firebase 로그인 (브라우저가 열려요)
2. 프로젝트 ID 질문: **그냥 Enter**를 누르면 새 프로젝트를 만들어요
3. 웹 앱 등록, `config.js`·`.firebaserc` 자동 작성
4. **잠깐 멈춰요.** 화면에 나온 링크를 열어서 **Get started → Gemini Developer API → 끝까지 진행**한 뒤 터미널로 돌아와 Enter
5. Remote Config 정책과 사이트 배포. 마지막에 `https://프로젝트ID.web.app` 주소가 나와요

> 처음 Firebase를 쓰는 계정이면 프로젝트 만들기가 약관 동의 때문에 실패할 수 있어요. 그때는 https://console.firebase.google.com 에서 프로젝트를 하나 직접 만들고, `npm run setup -- 그프로젝트ID`로 다시 실행하세요.

## 3. App Check 토큰 등록 (5분)
```bash
npm run serve
```
1. Chrome에서 **http://localhost:5050** 을 열면 화면 맨 위 노란 상자에 토큰이 떠요. **Copy**를 누르세요.
2. **Open App Check** 버튼 → 웹 앱 오른쪽 ⋮ → **디버그 토큰 관리(Manage debug tokens)** → 추가 → 붙여넣기 → 저장
3. 터미널에서 `Ctrl+C`로 serve를 끄고:
   ```bash
   npm run token -- 복사한토큰
   ```
   이러면 배포된 사이트에서도 같은 토큰을 써요. (해커톤 규정상 디버그 토큰 허용. 대회가 끝나면 콘솔에서 삭제하세요.)

## 4. Gemini Nano 켜기 (10분 + 다운로드 시간)
1. 주소창에 `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled** → Chrome 재시작
2. 배포된 사이트를 열고 오른쪽 위 **Prepare on-device model** → 진행률이 100%가 될 때까지 기다리기
3. 상태 칩이 **Gemini Nano ready**가 되면 끝이에요.
   - 진행이 안 되면 `chrome://on-device-internals`에서 상태를 확인하세요. 디스크 여유 공간(약 20GB 이상)과 GPU·RAM 사양이 필요해요.

## 5. 동작 확인 (5분)
배포된 사이트에서 샘플을 하나씩 실행해 보세요:
- **Angry customer email**: Cloud 패널에 가려진 텍스트, "Verified: 0 of N", Answer에 실명 복원
- **Production error log**: SECRET, 줄무늬 "Outer door shut"
- **Screenshot 탭 → Team chat screenshot**: "Screenshot, read on device"

에러가 나면 Answer 영역 문구와 F12 → Console 내용을 그대로 저한테 보내 주세요.

## 6. 영상 녹화 (20분)
1. `https://프로젝트ID.web.app/?tour` 를 열어요. Chrome 창은 크게, 확대는 100%로 두세요.
2. 샘플 하나를 먼저 실행해서 모델을 데워 두세요.
3. 화면 녹화를 시작하세요 (Windows `Win+Alt+R` 또는 Xbox Game Bar, Mac `Cmd+Shift+5`, 또는 OBS).
4. **Start demo tour**를 누르면 약 2분 동안 자동으로 진행되고, **영어 자막이 화면에 박혀서** 따로 말하거나 자막을 달 필요가 없어요.
5. 버튼이 다시 나타나면 녹화를 끝내요. 3분이 넘으면 안 돼요.
6. 유튜브에 **공개(Public)**로 올리세요. 제목 예: `Airlock: use cloud AI without handing it your secrets (#BuildHybridAI)`. 썸네일은 `docs/media/cover.png`를 쓰세요.

## 7. GitHub 공개 레포 (10분)
1. https://github.com/new 에서 이름 `airlock`, **Public**으로 만들기 (README 추가 체크는 하지 마세요)
2. 터미널에서:
   ```bash
   git init
   git add .
   git commit -m "Airlock: privacy-routed hybrid AI with Firebase AI Logic"
   git branch -M main
   git remote add origin https://github.com/<내아이디>/airlock.git
   git push -u origin main
   ```
3. 레포 오른쪽 **About ⚙**: 설명 `Use cloud AI without handing it your secrets. Firebase AI Logic hybrid inference + Gemini Nano.`, Website에 배포 주소, Topics에 `firebase gemini-nano hybrid-ai privacy buildhybridai`를 넣어요. 라이선스는 LICENSE 파일 덕분에 **Apache-2.0**으로 자동 표시돼요.
   - `config.js`에 들어간 Firebase 웹 설정은 원래 공개되는 값이라 괜찮아요.

## 8. Devpost 제출 (20분)
1. https://firebasehybridaihackathon.devpost.com 에서 **Join hackathon** → **Start a submission**
2. `docs/DEVPOST.md`를 칸별로 붙여넣고, `YOUR_PROJECT`를 실제 프로젝트 ID로 바꾸세요.
3. 입력할 것: Platform **Web/Chrome**, GitHub URL, YouTube URL, 사이트 URL
4. 이미지: `docs/media/cover.png`와 실제 실행 화면 캡처 2~3장(고객 메일 결과, SECRET 결과, 영수증)
5. 마지막 페이지에서 **Submit project**까지 누르세요. 저장만 하면 제출된 게 아니에요.

## 추천 일정
- **11/29(일)**: 2~5단계 (설정, 확인)
- **11/30(월) 낮**: 6~7단계 (영상, 레포)
- **11/30(월) 밤**: 8단계 제출. 늦어도 **12/1 새벽 6시 전**에 끝내세요.
