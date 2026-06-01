
export function parseBrazilianPriceToCents(input: string): number {
  if (typeof input !== 'string') return -1;
  const s = input
    .replace(/[^\d,]/g, '') // Keep only digits and comma
    .replace(',', '.');
  
  if (s.trim() === '') return -1;

  const v = parseFloat(s);
  if (isNaN(v)) return -1;

  return Math.round(v * 100);
}

export function formatCentsToBRL(cents: number): string {
  if (typeof cents !== 'number' || isNaN(cents)) return 'R$ 0,00';
  const value = cents / 100;
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatBRLInput(value: string): string {
    if (!value) return '';
    const digitsOnly = value.replace(/\D/g, '');
    if (digitsOnly.length === 0) return '';
    
    const numberValue = parseInt(digitsOnly, 10);
    const formatted = new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: 2,
    }).format(numberValue / 100);

    return formatted;
}
