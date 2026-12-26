-- Reversa de 008: quita la vista nueva. Después corre 007_*.down.sql, que la vuelve a crear
-- con las columnas originales y retira alex_precios_texto().
drop view public."Motos";
