# Data sources

All sources below were fetched on 2026-11-06 while building version 1.0.0.

| Data | URL | Notes |
|---|---|---|
| Weekly residential heating oil prices | https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPD2F_prs_dpgal_w.htm | Release 11/4/2026, latest week 11/02/26: U.S. 6.138, Connecticut 5.991, Maine 5.984. Read at call time, cached 1 hour. Keyless, public domain. |
| Weekly residential propane prices | https://www.eia.gov/dnav/pet/pet_pri_wfr_a_EPLLPA_prs_dpgal_w.htm | Latest week 11/02/26: U.S. 2.820, Maine 3.691, Texas 3.216. Next release 11/12/2026. |
| Weekly history per series | https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=W_EPD2F_PRS_NUS_DPG&f=W | Series ID taken from each table row's History link. U.S. heating oil 3.632 on 11/03/2025. |
| Summary page (cross-check) | https://www.eia.gov/petroleum/heatingoilpropane/ | U.S. heating oil 6.138, week -0.092, year +2.506; U.S. propane 2.820, week +0.089, year +0.375. |
| Heat content | https://www.eia.gov/energyexplained/units-and-calculators/british-thermal-units.php | Heating oil 1 gallon = 138,500 Btu; propane 1 gallon = 91,452 Btu; electricity 1 kWh = 3,412 Btu; natural gas 1 therm = 100,000 Btu. |

The test fixtures in `test/fixtures/` are the EIA pages downloaded on 2026-11-06.
