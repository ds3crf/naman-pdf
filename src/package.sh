set -e; cd /home/claude/pdfapp; V=$(node -p "require('./app/package.json').version")
mk() { # $1 = target resources/app dir
  rm -rf "$1"; mkdir -p "$1/core/node_modules/koffi/src" "$1/core/node_modules/@koromix"
  cp app/package.json app/loader.js "$1/"; sed -i 's/"main":"main.js"/"main":"loader.js"/' "$1/package.json"
  cp -r app/{main.js,main.src.js,export.src.js,preload.js,radial-preload.js,icon.png,icon.ico,ui,version.json} "$1/core/"
  cp node_modules/koffi/{package.json,index.cjs,LICENSE.txt} "$1/core/node_modules/koffi/"; cp -r node_modules/koffi/src/koffi "$1/core/node_modules/koffi/src/"
  cp -r dl/kw/package "$1/core/node_modules/@koromix/koffi-win32-x64"; cp node_modules/@rhwp/core/LICENSE "$1/core/ui/vendor/rhwp-LICENSE.txt"
  cp "$2" "$1/core/오픈소스.txt"
}
mk win/resources/app oss.txt
rm -rf port && mkdir -p "port/나만의PDF" && cp -r win/* "port/나만의PDF/" && cp guide.txt "port/나만의PDF/사용법.txt"
(cd port && rm -f ../out/NamanPDF_$V.zip && zip -qr -9 ../out/NamanPDF_$V.zip "나만의PDF")
(cd win/resources/app/core && rm -f ../../../../out/나만의PDF_업데이트_$V.npupdate && zip -qr -9 ../../../../out/나만의PDF_업데이트_$V.npupdate .)
ls -la out/NamanPDF_$V.zip out/*_$V.npupdate
