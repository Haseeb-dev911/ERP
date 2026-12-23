# Printing and Payslips

Templates are structured settings, never HTML. The designer sets style, header and footer fields, employee fields and up to four signature slots, with a PDF preview.

PDFs are rendered on the server with pdfkit. They use the figures stored on the payslip; an unapproved payroll is marked DRAFT. **All payslips** needs an approved payroll. The default template is used, or a built-in layout if there is none.

Signatures and logos are stored in the database, served only to permitted users, and checked to be real PNG or JPEG files (WEBP is converted in the browser).
