import fs from 'node:fs';
import solc from 'solc';
const src = fs.readFileSync('VeniceRescue.sol','utf8');
const input = { language:'Solidity', sources:{'VeniceRescue.sol':{content:src}}, settings:{ optimizer:{enabled:true,runs:200}, outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}} } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
if (out.errors) { for (const e of out.errors) console.error(e.formattedMessage); if (out.errors.some(e=>e.severity==='error')) process.exit(1); }
const c = out.contracts['VeniceRescue.sol']['VeniceRescue'];
fs.writeFileSync('VeniceRescue.json', JSON.stringify({abi:c.abi, bytecode:'0x'+c.evm.bytecode.object, deployedBytecode:'0x'+c.evm.deployedBytecode.object},null,2));
console.log('bytecode bytes', c.evm.bytecode.object.length/2);
