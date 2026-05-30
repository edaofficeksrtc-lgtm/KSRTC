const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

function injectPagination(key) {
  const tableSearch = `<Table>`;
  // we want to place renderPagination before <Table> and after </Table> 
  // Wait, right now it is after </Table>. We want it before <Table> too inside the <div>!
  // Actually, I can just replace all occurrences of `<Table>` with `<div className="border rounded-md">{renderPagination("key", lengthVar)}<Table>` maybe? No, that's not general enough. This is manual.
}
