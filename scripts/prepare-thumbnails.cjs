// Optional asset preparation, run with sharp installed after adding portraits.
// The original kit portraits remain untouched. Live player views use full size.
const sharp = require("sharp");
const fs = require("node:fs/promises");
const path = require("node:path");

async function main(){
  let count = 0, source = 0, output = 0;
  for(const folder of ["psl12","psl-additions","ipl/retained","ipl/players"]){
    const base = path.join("public",folder);
    const dest = path.join("public","thumbnails",folder);
    await fs.mkdir(dest,{recursive:true});
    const files = (await fs.readdir(base)).filter(f=>/\.(png|webp)$/i.test(f));
    async function worker(){
      while(files.length){
        const file = files.pop();
        const input = path.join(base,file);
        const info = await sharp(input).resize({width:128,withoutEnlargement:true})
          .webp({quality:78,effort:4}).toFile(path.join(dest,file+".webp"));
        count++;
        output += info.size;
        source += (await fs.stat(input)).size;
      }
    }
    await Promise.all(Array.from({length:4},worker));
  }
  console.log({count,source,output});
}
main().catch(error=>{console.error(error);process.exitCode=1});
