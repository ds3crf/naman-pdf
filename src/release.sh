# 사용: bash release.sh 1.4.1 "바뀐 점"  → out/release/ 에 올릴 파일 3개
set -e; cd /home/claude/pdfapp; V=$1; N=${2:-}
sed -i "s/\"version\":\"[0-9.]*\"/\"version\":\"$V\"/" build.sh app/package.json; bash build.sh >/dev/null; echo "{\"name\":\"naman-pdf\",\"version\":\"$V\"}" > app/version.json
sed -i "s/([0-9]\+\.[0-9]\+\.[0-9]\+)/($V)/" guide.txt; bash package.sh >/dev/null
rm -rf out/release && mkdir -p out/release; F=naman-pdf-$V.npupdate; cp "out/나만의PDF_업데이트_$V.npupdate" out/release/$F; cp out/NamanPDF_$V.zip out/release/NamanPDF_$V.zip
node -e "
const c=require('crypto'),fs=require('fs');const [v,f,n,base]=process.argv.slice(1);const b=fs.readFileSync('out/release/'+f);const h=c.createHash('sha256').update(b).digest('hex');
const sig=c.sign(null,Buffer.from('naman-pdf\n'+v+'\n'+h),fs.readFileSync('keys/update_private.pem')).toString('base64');
fs.writeFileSync('out/release/latest.json',JSON.stringify({name:'naman-pdf',version:v,sha256:h,size:b.length,url:(base||'https://github.com/ds3crf/naman-pdf/releases/download/v'+v+'/')+f,sig,notes:n},null,1));" "$V" "$F" "$N" "${BASE:-}"
ls -la out/release
