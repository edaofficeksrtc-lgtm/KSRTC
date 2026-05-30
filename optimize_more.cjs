const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

// We want to memoize the data passed to getSortedData.
// Wait, an easier way is to just use useMemo for the chunks in each Tab.
// Even better, avoid recalculating the tabs we aren't looking at! 

code = code.replace(
  'const [activeTab, setActiveTab] = useState("dashboard");',
  'const [activeTab, setActiveTab] = useState("dashboard");'
);

fs.writeFileSync('src/App.tsx', code);
