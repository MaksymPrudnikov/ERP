/* =====================================================================
   shape/consts  ·  v4.5-port
   Константы Smart-Shape: режимы уклона, углы, порядок, цвета рёбер.
   IN : —
   OUT: константы + буквенные имена рёбер
   Правило: файл не знает про цены, клиентов и заказы. Только вход→выход.
   ===================================================================== */

var SS_MODES=[{id:'m1',s1:1,s2:1},{id:'m2',s1:1,s2:-1},{id:'m3',s1:-1,s2:1},{id:'m4',s1:-1,s2:-1}];
var SS_CORNERS=[['none','None'],['single','Single'],['double','Double'],['triple','Triple']];
var SS_ORDER=['tl','tr','br','bl'];
var SS_BAD={};

function ssMode(id){for(var i=0;i<SS_MODES.length;i++)if(SS_MODES[i].id===id)return SS_MODES[i];return null;}
function ssCornerCount(t){return t==='single'?1:t==='double'?2:t==='triple'?3:0;}
function ssAlpha(z){var n=z+1,s='';while(n>0){n--;s=String.fromCharCode(65+(n%26))+s;n=Math.floor(n/26);}return s;}
function ssLetter(i){return ssAlpha(i+4);}
function ssNum(v){var r=fabParseDimStrict(v);return r.ok?r.v:0;}
function ssNN(v){return Math.max(0,ssNum(v));}
