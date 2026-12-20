import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const program=fileURLToPath(new URL(process.platform==='darwin'?'../.mac-runtime/StudioPanel':'./StudioLikes.exe',import.meta.url));

export function readStudioTotal(){
  return new Promise(resolve=>{
    execFile(program,process.platform==='darwin'?['--likes']:[],{windowsHide:true,timeout:3500,maxBuffer:512,encoding:'utf8'},(err,stdout)=>{
      if(err)return resolve(null);
      try{
        const {total}=JSON.parse(stdout.replace(/^\uFEFF/,''));
        resolve(Number.isSafeInteger(total)&&total>=0?total:null);
      }catch{resolve(null);}
    });
  });
}

// Poll independently from the gift worker. Late reads belong to the room
// and the output session in which they began, never to a subsequent round.
export function likeSampler(game,read=readStudioTotal){
  let room=null,epoch=0,busy=false,next=0,closed=false;
  return {
    update(active,now){
      if(closed)return;
      const current=active&&!game.paused?game.lobby:null;
      if(room!==current){
        if(room&&room===game.lobby){
          game.lastTotal=null;
          game.lastGoodAt=null;
          room.likeSource='waiting';
        }
        room=current;epoch++;next=0;
      }
      if(!room||busy||now<next)return;
      busy=true;
      next=now+2400;
      const id=epoch,round=game.round;
      return Promise.resolve().then(read).then(total=>{
        if(!closed && id===epoch && room===game.lobby && Number.isSafeInteger(total)&&total>=0)
          game.observeTotal(total,round,'studio');
      }).catch(()=>{}).finally(()=>{busy=false;});
    },
    close(){closed=true;room=null;epoch++;}
  };
}