// Bairros de Arcos (MG) com o ponto central de cada um, levantados no OpenStreetMap (busca reversa, 27/11/2026).
// Serve para o mapa e para a demonstração. Com a integração, o bairro e o ponto vêm do endereço do pedido.
export const BAIRROS = [
  ['Centro', -20.2822, -45.5394], ['Floresta', -20.26248, -45.55733], ['Esperança 2', -20.26471, -45.532], ['Esperança', -20.27143, -45.544],
  ['Castelo', -20.30332, -45.52], ['Nova Morada II', -20.28989, -45.514], ['Mangabeiras', -20.30164, -45.544], ['Jardim Canadá', -20.29157, -45.564],
  ['São Judas', -20.28821, -45.556], ['Santo Antônio', -20.29157, -45.532], ['Vila Boa Vista', -20.28486, -45.528], ['Novo Olaria', -20.2815, -45.524],
  ['Nossa Senhora Aparecida', -20.305, -45.552], ['Vila Calcita', -20.29829, -45.552], ['Sion', -20.29829, -45.536], ['Sol Nascente', -20.29829, -45.528],
  ['São José', -20.29157, -45.544], ['Jardim Bela Vista', -20.28486, -45.552], ['Lourdes', -20.28486, -45.544], ['Novo Eldorado', -20.27814, -45.56],
  ['Grajaú', -20.27814, -45.552], ['Cruzeiro', -20.27814, -45.544], ['Buritis', -20.27814, -45.536], ['Olaria', -20.27814, -45.528],
  ['Eldorado', -20.27143, -45.56], ['Gameleira', -20.26471, -45.544],
].map(([nome, lat, lon]) => ({ nome, lat, lon }));
export const bairro = (nome) => BAIRROS.find((b) => b.nome === nome) || null;
