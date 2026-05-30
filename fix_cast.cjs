const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  'if (btnDeck) btnDeck.style.display = \'none\';',
  'if (btnDeck) (btnDeck as HTMLElement).style.display = \'none\';'
);

code = code.replace(
  'if (btnDeck) btnDeck.style.display = \'flex\';',
  'if (btnDeck) (btnDeck as HTMLElement).style.display = \'flex\';'
);

code = code.replace(
  'if (btnDeck) btnDeck.style.display = \'flex\';',
  'if (btnDeck) (btnDeck as HTMLElement).style.display = \'flex\';'
);


fs.writeFileSync('src/App.tsx', code);
console.log('Fixed btnDeck style');
