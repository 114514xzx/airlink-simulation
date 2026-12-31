// Business-flow fixtures start after first-run setup. Fresh browsers and
// the two entry files are covered in oobe-check and entry-check instead.
module.exports=page=>page.addInitScript(()=>localStorage.setItem('airlink.setup.v1','done'))
