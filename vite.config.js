import {copyFileSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {viteSingleFile} from 'vite-plugin-singlefile'

const project = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  root:resolve(project,'src'),
  base:'./',
  plugins:[
    react(),
    viteSingleFile(),
    {
      name:'bundle-notices',
      transformIndexHtml(html){
        const notices = readFileSync(resolve(project,'THIRD_PARTY_NOTICES.txt'),'utf8')
          .replaceAll('&','&amp;').replaceAll('<','&lt;')
        return html.replace('</body>', '<template id="third-party-licenses">'+notices+'</template></body>')
      }
    },
    {
      name:'offline-entry',
      apply:'build',
      writeBundle({dir}, bundle){
        if (dir && bundle['index.html']) {
          copyFileSync(resolve(dir,'index.html'),resolve(project,'index.html'))
        }
      }
    }
  ],
  build:{outDir:resolve(project,'dist'),emptyOutDir:false,target:'es2020',reportCompressedSize:false}
})

