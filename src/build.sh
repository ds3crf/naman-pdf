set -e; cd /home/claude/pdfapp; U=app/ui
cp node_modules/mupdf/dist/{mupdf.js,mupdf-wasm.js,mupdf-wasm.wasm} $U/vendor/; cp node_modules/tesseract.js/dist/tesseract.min.js $U/vendor/; cp node_modules/tesseract.js/dist/worker.min.js $U/ocr/
cp node_modules/tesseract.js-core/tesseract-core*lstm.wasm.js $U/ocr/
for l in kor eng; do cp node_modules/@tesseract.js-data/$l/4.0.0_best_int/$l.traineddata.gz $U/ocr/; done
G=node_modules/@expo-google-fonts; cp $G/nanum-gothic/400Regular/*.ttf $U/fonts/nanum.ttf; cp $G/nanum-gothic/700Bold/*.ttf $U/fonts/nanumb.ttf; cp $G/nanum-myeongjo/400Regular/*.ttf $U/fonts/myeongjo.ttf
cp node_modules/@rhwp/core/rhwp.js node_modules/@rhwp/core/rhwp_bg.wasm $U/vendor/
npx esbuild app/main.src.js --bundle --platform=node --external:electron --external:koffi --minify-syntax --outfile=app/main.js --log-level=warning
echo '{"name":"naman-pdf","productName":"나만의 PDF","version":"1.4.0","main":"main.js","license":"AGPL-3.0-or-later"}' > app/package.json
