# 티니의 미적분 여행 — 강의용 (Firebase + GitHub Pages)

## 파일
- `index.html` — 게임 (기존 티니와 같음, 서버 연결만 Firebase로 바뀜)
- `tini-firebase.js` — 로그인·저장·친구들·하트·오류 제보를 Firebase로 처리
- `firebase-config.js` — **Firebase 설정값을 넣는 곳**
- `firestore.rules` — Firestore 보안 규칙 (콘솔의 '규칙' 탭에 붙여 넣기)
- `vendor/` — Firebase 프로그램 파일 (학교 인터넷에서 외부 사이트가 막혀도 되도록 같이 올림)

## Firebase 준비 (한 번만)
1. https://console.firebase.google.com 에서 프로젝트 만들기 (예: tini-lecture, 애널리틱스는 꺼도 됨)
2. **Authentication → 시작하기 → 로그인 방법 → 이메일/비밀번호 사용 설정**
3. **Firestore Database → 데이터베이스 만들기** (위치: asia-northeast3 서울, 프로덕션 모드)
4. Firestore → **규칙** 탭에 `firestore.rules` 내용을 붙여 넣고 게시
5. 프로젝트 설정(톱니) → 내 앱 → **웹 앱 추가(</>)** → 나오는 `firebaseConfig` 값을 `firebase-config.js`에 붙여 넣기
6. Authentication → 설정 → **승인된 도메인**에 `깃허브아이디.github.io` 추가

## GitHub Pages 배포
저장소에 이 폴더의 파일을 모두 올리고 → Settings → Pages → Branch: main / (root) → Save.
주소: `https://깃허브아이디.github.io/저장소이름/`

## 선생님용 학습 기록 화면
- 주소: `https://heewonsong1114.github.io/tini/teacher.html`
- 게임에서 관리자 아이디 **heewon** 으로 가입한 비밀번호로 들어가요. (다른 아이디는 못 들어가요)
- 학생 요약 · 단원(마을)별 성취도 · 학생 상세(날짜별 학습 시간, 미션 풀이 기록) · 오류 제보, CSV 내려받기
- 관리자 아이디를 바꾸려면 `teacher.html`의 `ADMIN_ID`와 `firestore.rules`의 `admin()` 이메일 값을 함께 바꿔요.

## 선생님이 확인하는 곳 (Firebase 콘솔 → Firestore)
- `bugs` 오류 제보 · `snacks` 간식 교환 기록 · `users` 참가자(닉네임·레벨·별) · `private` 이름(실명)
- 비밀번호를 잊은 참가자: Authentication → 사용자에서 해당 계정 삭제 후 다시 가입

## 참고
- 아이디는 Firebase에 `u(아이디를 바꾼 글자)@tini.example.com` 형태로 저장돼요. 실제 메일은 가지 않아요.
- 무료 요금제(Spark)로 충분해요. (하루 읽기 5만·쓰기 2만 회)
