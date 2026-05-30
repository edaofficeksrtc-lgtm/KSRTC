const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

// replace handleExportPDF
code = code.replace(
    /\/\/ jsPDF high fidelity document builder[\s\S]*?doc\.save\(\`KSRTC_Profile_\$\{emp\.penNumber \|\| "Employee"\}\.pdf\`\);\n                        };/,
    `// html2canvas high fidelity document builder
                        const handleExportPDF = async () => {
                          const element = document.getElementById("report-capture-card");
                          if (!element) return;
                          
                          // Hide the action buttons temporarily while capturing
                          const btnDeck = element.querySelector('.export-btn-deck');
                          if (btnDeck) btnDeck.style.display = 'none';

                          try {
                            const canvas = await html2canvas(element, {
                              scale: 2, 
                              useCORS: true,
                              logging: false,
                              backgroundColor: "#ffffff",
                              windowWidth: 1024
                            });
                            
                            if (btnDeck) btnDeck.style.display = 'flex';

                            const imgData = canvas.toDataURL('image/jpeg', 1.0);
                            
                            // A4 size: 210 x 297 mm
                            const pdf = new jsPDF('p', 'mm', 'a4');
                            const pdfWidth = pdf.internal.pageSize.getWidth();
                            // subtract margins if desired, let's say 10mm margin
                            // calc height proportional to width
                            const imgProps = pdf.getImageProperties(imgData);
                            const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
                            
                            pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
                            pdf.save(\`KSRTC_Profile_\$\{emp.penNumber || "Employee"\}.pdf\`);
                          } catch (e) {
                            console.error("Failed to generate PDF", e);
                            if (btnDeck) btnDeck.style.display = 'flex';
                            alert("Failed to generate PDF document.");
                          }
                        };`
);

// Add IDs
code = code.replace(
    `<Card className="bg-card border shadow-md overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-250">`,
    `<Card id="report-capture-card" className="bg-card border shadow-md overflow-hidden animate-in fade-in slide-in-from-bottom-3 duration-250 bg-white">`
);

code = code.replace(
    `className="flex flex-wrap items-center gap-2"`,
    `className="export-btn-deck flex flex-wrap items-center gap-2"`
);

// Add html2canvas import if missing
if (!code.includes('import html2canvas')) {
    code = code.replace('import { jsPDF } from "jspdf";', 'import { jsPDF } from "jspdf";\nimport html2canvas from "html2canvas";');
}

fs.writeFileSync('src/App.tsx', code);
console.log('PDF export improved.');
