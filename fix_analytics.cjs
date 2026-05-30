const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

const regexMap = /\{getSortedData\(\s*categories\.map\(\(c\) => \{[\s\S]*?\),[\n\s]*"analytics",\n\s*"category",\n\s*"asc",*\s*\)/m;
code = code.replace(regexMap, '{sortedCategories');

code = code.replace(/tableSorts\.categories/g, 'tableSorts.analytics');
code = code.replace(/"categories",\n\s*"category",\n\s*"asc",/m, '"analytics",\n                              "category",\n                              "asc",');

fs.writeFileSync('src/App.tsx', code);
console.log('Fixed analytics');
