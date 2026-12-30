/** Opens the ERICards search in a new tab; the page only takes a POST form. */
export function openEricards(unNumber: string, substance: string): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://www.ericards.net/psp/ericards.psp_search_result';
  form.target = '_blank';

  const fields = { unnumber: unNumber, substance, operators: 'OR' };
  for (const [name, value] of Object.entries(fields)) {
    const element = document.createElement('input');
    element.name = name;
    element.value = value;
    form.appendChild(element);
  }

  document.body.appendChild(form);
  form.submit();
  form.remove();
}
