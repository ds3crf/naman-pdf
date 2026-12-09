# 나만의 PDF

광고 없는 개인용 윈도우 PDF 프로그램입니다. 파일은 PC 안에서만 처리합니다.

- 보기·인쇄(벡터), 문단 단위 글자 수정, 주석·도장·서명, 페이지 정리·병합·분할
- 워드·엑셀·PPT·그림 변환, 한글(HWP·HWPX) 내장 변환, 한글 OCR, 압축, 암호, 비교
- 탐색기에서 파일을 끌다가 Q → 동그란 변환 메뉴
- 자동 업데이트: 이 저장소의 Releases에서 전자서명(Ed25519)을 확인한 업데이트만 받습니다 (`src/update_public.pem`)

## 설치
[Releases](https://github.com/ds3crf/naman-pdf/releases/latest)에서 `NamanPDF_버전.zip`을 받아 압축을 풀고 `NamanPDF.exe` → 첫 화면 [설치].

## 소스와 사용권
`src/`에 프로그램 소스가 있습니다. MuPDF(AGPL-3.0)를 쓰므로 이 프로그램도 AGPL-3.0을 따릅니다.
사용한 공개 소프트웨어: MuPDF, Electron, Tesseract.js, rhwp(MIT), koffi(MIT), docx, ExcelJS, PptxGenJS, Lucide, 나눔글꼴(OFL).
