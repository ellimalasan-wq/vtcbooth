ALTER TABLE leads ADD COLUMN age INTEGER
  CHECK (age IS NULL OR age BETWEEN 0 AND 130);
ALTER TABLE leads ADD COLUMN designation TEXT;
ALTER TABLE leads ADD COLUMN department TEXT;
ALTER TABLE leads ADD COLUMN hospital_type TEXT
  CHECK (hospital_type IS NULL OR hospital_type IN (
    'Government Hospital',
    'Private Hospital',
    'Specialty Hospital',
    'Diagnostic / Imaging Center',
    'Medical Clinic',
    'Other'
  ));
ALTER TABLE leads ADD COLUMN hospital_type_other TEXT;
ALTER TABLE leads ADD COLUMN existing_client TEXT
  CHECK (existing_client IS NULL OR existing_client IN ('Yes', 'No'));
ALTER TABLE leads ADD COLUMN acquired_brands_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(acquired_brands_json) AND json_type(acquired_brands_json)='array');
ALTER TABLE leads ADD COLUMN brands_other TEXT;
ALTER TABLE leads ADD COLUMN partnership_duration TEXT
  CHECK (partnership_duration IS NULL OR partnership_duration IN (
    'Less than 1 year',
    '1–3 years',
    '4–5 years',
    '5–10 years',
    'More than 10 years',
    'Not yet a partner'
  ));
