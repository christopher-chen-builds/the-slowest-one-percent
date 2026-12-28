import {rmSync, mkdirSync, copyFileSync} from 'node:fs';
rmSync('dist',{recursive:true,force:true});
mkdirSync('dist');
for (const name of ['app.js','model.js','worker.js','index.html','mark.svg','style.css']) {
  copyFileSync('web/'+name,'dist/'+name);
}
