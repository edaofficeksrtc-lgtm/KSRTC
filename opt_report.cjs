const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

if (code.includes('matched.map((e) => (')) {
  code = code.replace(
    'matched.map((e) => (',
    'matched.slice(0, 50).map((e, idx) => (\n                                  // Only show first 50 results to keep UI responsive \n'
  );
  
  // also add a small notice at the end if it was truncated
  code = code.replace(
    /(\n\s*\}\)\(\)\}\n\s*<\/div>)/,
    '\n                              {trimmed && matched.length > 50 && (\n                                <div className="p-2 text-center text-[10px] text-slate-500 bg-slate-50">\n                                  Showing 50 of {matched.length} results. Please keep typing to refine.\n                                </div>\n                              )}$1'
  );
  
  fs.writeFileSync('src/App.tsx', code);
  console.log("Fixed report suggestion limits");
} else {
  console.log("Could not find matched.map in src/App.tsx");
}
