import { shortProductName } from '../../../../packages/ui-mobile/src/productName';

describe('short product names on orders', () => {
  it.each([
    ['Foaming Dry Shampoo for Dogs & Cats 100 ml | Waterless, Hypoallergenic, Paraben Free', null, 'Foaming Dry Shampoo for Dogs & Cats 100 ml', ''],
    ['Fuel Paws Adult Dry Dog Food with Chicken – 2 kg + 500 g Free (2.5 kg Jar) | All Breeds', null, 'Fuel Paws Adult Dry Dog Food with Chicken', '2 kg + 500 g Free (2.5 kg Jar)'],
    ['Escape-Proof Cat Harness & Leash Set | Adjustable Nylon Body Belt – Solid Colours', 'Medium', 'Escape-Proof Cat Harness & Leash Set', 'Solid Colours, Medium'],
    ['SITSNOOZE Orthopaedic Bed for Dogs – Blue', 'Blue', 'SITSNOOZE Orthopaedic Bed for Dogs', 'Blue'],
    ['Plain Treat', 'Standard', 'Plain Treat', ''],
    ['| Odd', null, '| Odd', ''],
  ])('%s', (name, variant, title, detail) => expect(shortProductName(name, variant)).toEqual({ title, detail }));
});
