# 밴두

모바일 합주방에서 방장이 정한 시각·BPM·배속을 기준으로 파트별 현재 마디를 표시합니다. Cloudflare Workers 호환 Sites 호스팅과 R2 객체 저장소를 사용합니다.

## 실행과 배포

Node.js에서 `npm run build && npm run validate`로 Worker 번들을 검증합니다. 로컬 R2 에뮬레이터는 `npx wrangler dev --config wrangler.jsonc`로 실행합니다. Sites 공식 배포는 .openai/hosting.json의 프로젝트에 dist/server/index.js를 포함하는 아카이브로 진행합니다.

## 악보

첫 합주는 밴두의 12마디 창작 합주곡입니다. 세 상용 곡은 공식 영상과 악보 판매처를 연결합니다. 밴드에 공유할 수 있는 PDF·JPG·PNG를 곡 준비 화면에서 등록하세요. 등록 초안은 기기의 IndexedDB에 저장되며 방을 열 때 선택한 곡의 파트보가 방에 복사됩니다. 초대 링크를 아는 사람은 해당 방의 악보를 읽을 수 있습니다. 방장 키는 만든 탭의 sessionStorage에 보관합니다. 4/4 고정 템포를 지원하며 반복 구간은 실제 연주 순번으로 등록합니다. PDF를 열 때 버전을 고정한 PDF.js를 jsDelivr에서 불러옵니다.
