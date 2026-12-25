const fs=require('node:fs'),path=require('node:path')
const files=['src/components/LICENCE.md','src/components/reactbits-license.md','assets/fonts/LICENSE']
const pkgs=Object.entries(JSON.parse(fs.readFileSync('package-lock.json','utf8')).packages)
for(const [folder,meta] of pkgs)if(folder&&!meta.dev&&fs.existsSync(folder)){
  const name=fs.readdirSync(folder).find(n=>/^licen[sc]e(\.(md|txt))?$/i.test(n))
  if(name)files.push(path.join(folder,name))
}
const text=files.map(file=>'\n\n'+file.split(path.sep).join('/')+'\n\n'+fs.readFileSync(file,'utf8')).join('')
fs.writeFileSync('THIRD_PARTY_NOTICES.txt',text)
console.log(files.length+' project notices')

