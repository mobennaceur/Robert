import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amount, csv } from '../../web/csv.ts';

test('export : lisible par un tableur français, sans formule cachée dans un nom', () => {
  const text = csv([
    ['Nom', 'Montant'],
    ['=HYPERLINK("http://piege")', amount(-1_250)],
    ['L’Escale "Nord" ; Orly', amount(4_300)],
    ['+33612345678', null],
  ]);
  assert.equal(
    text,
    `\ufeff"Nom";"Montant"\n"'=HYPERLINK(""http://piege"")";"-12,50"\n"L’Escale ""Nord"" ; Orly";"43,00"\n"+33612345678";""`,
  );
});
