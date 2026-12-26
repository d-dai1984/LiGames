// Read static registry entries without importing any game or executing its code.
import {readFileSync, existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
const file = resolve(process.argv[2] || 'src/apps/registry.ts');
const ts = createRequire(file)('typescript');
const ast = ts.createSourceFile(file, readFileSync(file,'utf8'), ts.ScriptTarget.Latest, true);
const decl = ast.statements.filter(ts.isVariableStatement).flatMap(s=>[...s.declarationList.declarations]).find(d=>d.name.getText(ast)==='COCKPIT_APPS');
function unwrap(n) {
  while(n && (ts.isAsExpression(n)||ts.isSatisfiesExpression(n)||ts.isParenthesizedExpression(n))) n=n.expression;
  return n;
}
const list=unwrap(decl?.initializer);
if(!list || !ts.isArrayLiteralExpression(list)) throw Error('Check COCKPIT_APPS manually');
function field(o,k) {
  if (!o || !ts.isObjectLiteralExpression(o)) return;
  return unwrap(o.properties.find(p=>ts.isPropertyAssignment(p) && p.name.text===k)?.initializer);
}
function str(o,k) {
  const n=field(o,k);
  return n && ts.isStringLiteralLike(n)?n.text:undefined;
}
const out=[];
for(const entry of list.elements) {
  const app=unwrap(entry);
  const id=str(app,'id'), kind=str(app,'kind'), m=field(app,'collectionMeta');
  if(!id || !kind) throw Error('Inspect dynamic registry entry at '+entry.getStart(ast));
  if(kind!=='game'||id==='game-hub'||!m) continue;
  const url=str(m,'screenshotUrl');
  const path=url && !/^(?:https?:|data:|\/\/)/.test(url)?resolve(dirname(file),'../../public',url.replace(/^\/+/,'')):null;
  out.push({id,title:str(app,'title'),posterTitle:str(m,'posterTitle'),summary:str(m,'summary')||str(app,'description'),badge:str(m,'badgeLabel'),screenshot:path&&existsSync(path)?path:null});
}
if(!out.length||new Set(out.map(g=>g.id)).size!==out.length) throw Error('Empty or duplicate game list');
console.log(JSON.stringify(out,null,2));
