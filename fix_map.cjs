const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

// The original map might be `return matched.slice(0, 50).map(emp => {` or something? Wait! Let's find exactly what it is.
const regex = /return matched\.(?:slice\([^)]+\)\.)?map\(([\s\S]*?) => \{/;
const match = code.match(regex);
if (match) {
  console.log("Found: " + match[0]);
  let replacement = `return matched.slice(0, 50).map(${match[1]} => {`;
  code = code.replace(match[0], replacement);
  fs.writeFileSync('src/App.tsx', code);
} else {
  console.log("Could not find matched.map loop");
}
