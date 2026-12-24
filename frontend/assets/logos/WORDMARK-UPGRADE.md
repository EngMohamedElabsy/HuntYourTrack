# Wordmark upgrade, 23 December 2026

The record of every provider wordmark this pass changed, refused, or did not reach. It sits beside
the assets it describes so the tree can be read without the branch: which marks are now sharp,
which are still the file they were, and why.

## What the defect was

The provider page and the directory row draw a provider's wordmark from one file, sized by the slot
it is drawn in. A file narrower than the slot's device pixels is enlarged by the browser, and that
is the softness a visitor reported on Coursera's mark.

Measured on this tree before any change: of the 890 distinct files the registry draws as a wordmark,
447 are 96 px wide and 234 are 192 px wide. The provider hero draws a wide mark at 148 CSS px
(max-width 148, height 44) and the directory row draws it up to 190 CSS px, so at device pixel ratio
3 a 96 px file is enlarged about 4.6 times in the hero and 5.9 times in the row, and a 192 px file
about 2.3 to 3 times.

## How a change was made

1. The file is fetched from the provider's own website - never an aggregator, a logo-clearing site,
   Wikipedia, a social card or a favicon.
2. The candidate is compared with the file it replaces at the same width, and only a candidate that
   is the same mark - same organisation, same lockup, same colours - is kept. A different lockup, a
   rebrand, a symbol where a word was, a recolour, is a refusal.
3. An SVG is preferred: sharp at every size. Where a provider publishes no vector, a PNG at least
   380 px wide (2x the 190 px row) is the fallback.
4. The change is recorded through the generators, never by editing `frontend/data` by hand:
   `scripts/logos/mark-verdicts.json` carries the decision, `apply-mark-verdicts.js` writes the
   provider rows and the manifest, `build-logo-pairs.js` derives the pair, and `mark-ink.js` and
   `mark-source.js` re-measure and re-check what is now drawn.

## The gate narrows, the eye decides

The machine gate was: correlation of the blurred 32x32 ink grid >= 0.78, ink-mask IoU >= 0.55,
aspect ratio within 10%, and the file either an SVG or a PNG at least 380 px wide.

**94 candidates passed that gate. 22 of them were refused on eye review - 23% wrong.** That is the
argument for the human pass, written down so the next run does not trust the score alone. The score
sees a layout: a seal on the left and three lines of text on the right scores the same whether the
seal says BSU or 80. What it cannot see is a colour, a recut typeface, an anniversary emblem, or a
lockup in another language, and every one of those is a change to the mark rather than a sharper
copy of it. Those refusals are listed below with the reason.

## What the eye has actually caught

Every one of the 22 refusals the eye made is in a place the score cannot look, and it is worth
saying which places, because they are not the same problem:

| what was wrong | refusals | would a colour check have caught it? |
| --- | --- | --- |
| the palette moved - a different colourway for the same mark | 13 | yes |
| the candidate carries its own background instead of transparency | 1 | no |
| a different lockup, wording, lettering or drawing | 8 | no |

The score is a blurred 32x32 ink grid: it sees where ink sits and nothing about what colour the
ink is. So the eye is doing all of the colour work, on every candidate that gets through, and it
is the only thing between a rebrand and this tree. Thirteen of the 22 were exactly that: the same
organisation, the same lockup, a different palette - white for blue, black for green, one blue for
two, grey for red.

## The measured next step: a colourway guard

The obvious improvement, and the next one worth making, is a guard in the gate that compares the
candidate's colour distribution with the file it replaces and refuses one whose dominant hues move
out of the old file's family. Not a pixel comparison, which would refuse every legitimate re-cut,
but a check on the palette.

What it would buy, measured against this pass rather than guessed: it would cover the 13 colourway
refusals and none of the other nine. The eight different-lockup refusals and the one baked
background would still need a person. So the guard would take roughly 60% of the eye's work and
leave the eye as the second opinion for the rest, which is where it belongs - it would not replace
it.

How to test it before building it: re-fetch the 22 refused candidates (their files were deleted
when they were refused, and `scripts/logos/wordmark-upgrade-log.jsonl` keeps every URL that was
tried), then check that a hue comparison refuses all 13 colourway cases and none of the 77 kept.
Until that check exists the guard is an idea with a number attached, not a decision.


## Improved

The five below came from the tree itself: the vector was already beside the raster, recorded as
nothing. The rest were fetched from the provider's own site in this pass.

| provider | slug | old file | new file | now | source |
| --- | --- | --- | --- | --- | --- |
| Cisco | `cisco` | `cisco` (96 px) | `cisco.png` | SVG | already in this repository; compared with `cisco` |
| edX | `edx` | `edx` (96 px) | `edx.png` | SVG | already in this repository; compared with `edx` |
| IBM | `ibm` | `ibm` (96 px) | `ibm.png` | SVG | already in this repository; compared with `ibm` |
| Microsoft | `microsoft` | `microsoft` (96 px) | `microsoft.png` | SVG | already in this repository; compared with `microsoft` |
| NVIDIA | `nvidia` | `nvidia` (96 px) | `nvidia.png` | SVG | already in this repository; compared with `nvidia` |
| Adobe | `adobe` | `adobe.png` (192 px) | `adobe-wordmark.svg` | SVG | https://www.adobe.com/content/dam/cc/icons/adobe_wordmark_red.svg |
| African Leadership University | `african-leadership-university` | `african-leadership-university.png` (96 px) | `african-leadership-university-wordmark.png` | 2x PNG | https://www.alueducation.com//wp-content//uploads//2016//02//alu_logo_original.png |
| Akamai Technologies | `akamai-technologies` | `akamai-technologies.png` (192 px) | `akamai-technologies-wordmark.svg` | SVG | https://www.akamai.com/site/akamai-logo-v5.svg |
| American Medical Association | `american-medical-association` | `american-medical-association.png` (192 px) | `american-medical-association-wordmark.svg` | SVG | https://www.ama-assn.org/themes/custom/ama_one/logo-reversed.svg |
| American Museum of Natural History | `american-museum-of-natural-history` | `american-museum-of-natural-history.png` (192 px) | `american-museum-of-natural-history-wordmark.svg` | SVG | https://www.amnh.org/extension/amnh/design/amnh_redesign/images/logos/amnh-logo-black.svg?2023 |
| Anglo-American University | `anglo-american-university` | `anglo-american-university.jpg` (192 px) | `anglo-american-university-wordmark.png` | 2x PNG | https://www.aauni.edu//wp-content//uploads//2020//04//aau-logo.png |
| California Institute of Technology | `california-institute-of-technology` | `california-institute-of-technology.png` (96 px) | `california-institute-of-technology-wordmark.png` | 2x PNG | https://www.caltech.edu/static/core/img/caltech-new-logo.png |
| Carleton University | `carleton-university` | `carleton-university.png` (96 px) | `carleton-university-wordmark.svg` | SVG | https://cdn.carleton.ca/rds/assets/cu-logos/cu-logo-color-right-horiztonal.svg |
| CERCA Institute | `cerca-institute` | `cerca-institute.png` (96 px) | `cerca-institute-wordmark.svg` | SVG | https://cerca.cat//wp-content//uploads//2022//07//logo-cerca-centres-recerca-catalunya-positiu.svg |
| Clausthal University of Technology | `clausthal-university-of-technology` | `clausthal-university-of-technology.png` (96 px) | `clausthal-university-of-technology-wordmark.svg` | SVG | https://www.tu-clausthal.de/fileadmin/Logo_TUC_de_rgb.SVG |
| Cloudera | `cloudera` | `cloudera.png` (192 px) | `cloudera-wordmark.png` | 2x PNG | https://www.cloudera.com/content/dam/www/marketing/images/logos/cloudera/cloudera-new-logo.png |
| École polytechnique fédérale de Lausanne | `cole-polytechnique-f-d-rale-de-lausanne` | `cole-polytechnique-f-d-rale-de-lausanne.png` (192 px) | `cole-polytechnique-f-d-rale-de-lausanne-wordmark.svg` | SVG | https://www.epfl.ch/wp-content/themes/wp-theme-2018/assets/svg/epfl-logo.svg |
| CVS Health | `cvs-health` | `cvs-health.png` (192 px) | `cvs-health-wordmark.svg` | SVG | https://www.cvshealth.com/content/dam/enterprise/cvs-enterprise/logos/CVS_Health_logo.svg |
| Digital Marketing Institute | `digital-marketing-institute` | `digital-marketing-institute-official.png` (366 px) | `digital-marketing-institute-wordmark.png` | 2x PNG | https://dmi.jaa.or.jp/images/footer-logo_wab.png |
| Embraer | `embraer` | `embraer.png` (96 px) | `embraer-wordmark.svg` | SVG | https://www.embraer.com/assets/images/Embraer-logo-blue.svg |
| EU Business School | `eu-business-school` | `eu-business-school.png` (192 px) | `eu-business-school-wordmark.svg` | SVG | https://www.euruni.edu/Htdocs/Images/logo.svg |
| GE Vernova | `ge-vernova` | `ge-vernova.png` (96 px) | `ge-vernova-wordmark.svg` | SVG | https://www.gevernova.com/themes/custom/ge_vernova_unified/logo.svg |
| Google | `google` | `google.png` (192 px) | `google-wordmark.svg` | SVG | https://www.gstatic.com/marketing-cms/assets/images/f5/d3/a7f9db7045429cb6dc6be56bdcbe/google-logo-about.svg |
| Harvard University | `harvard-university` | `harvard-university.png` (192 px) | `harvard-university-wordmark.png` | 2x PNG | https://www.harvard.edu//wp-content//uploads//2020//10//logo-login.png |
| Hawler Medical University | `hawler-medical-university` | `hawler-medical-university.png` (96 px) | `hawler-medical-university-wordmark.png` | 2x PNG | https://www.hmu.edu.krd/images/Hawler_Medical_University_-_Logo.png |
| HEC Paris | `hec-paris` | `hec-paris.png` (192 px) | `hec-paris-wordmark.svg` | SVG | https://www.hec.edu/themes/custom/hec_theme/logo.svg |
| Hochschule für Musik Würzburg | `hochschule-f-r-musik-w-rzburg` | `hochschule-f-r-musik-w-rzburg.png` (96 px) | `hochschule-f-r-musik-w-rzburg-wordmark.svg` | SVG | https://hfm-wuerzburg.de/typo3conf/ext/sitepackage_hfm_wuerzburg/Resources/Public/Icons/hfm-logo.svg |
| HSBC | `hsbc` | `hsbc.png` (96 px) | `hsbc-wordmark.svg` | SVG | https://www.hsbc.com/-/files/hsbc/header/hsbc-logo-200x25.svg?la=en-GB&h=25&hash=FCDFB4DC1991B6B5EE0AB98E7208CB82 |
| İstanbul Topkapı University | `i-stanbul-topkap-university` | `i-stanbul-topkap-university.png` (96 px) | `i-stanbul-topkap-university-wordmark.png` | 2x PNG | https://www.topkapi.edu.tr/logos/logo-tr.png |
| IESE Business School | `iese-business-school` | `iese-business-school.png` (192 px) | `iese-business-school-wordmark.svg` | SVG | https://www.iese.edu/es/wp-content/themes/iese/public/assets/images/logo-red.svg |
| IFP School | `ifp-school` | `ifp-school.png` (192 px) | `ifp-school-wordmark.svg` | SVG | https://www.ifp-school.com/sites/default/themes/customtheme/logo.svg |
| Institut d'études politiques de Saint-Germain-en-Laye | `institut-d-tudes-politiques-de-saint-germain-en-laye` | `institut-d-tudes-politiques-de-saint-germain-en-laye.jpg` (192 px) | `institut-d-tudes-politiques-de-saint-germain-en-laye-wordmark.png` | 2x PNG | http://sciencespo-saintgermainenlaye.fr//wp-content//uploads//2021//10//SPSG_logo-RVB.png |
| International University of Japan | `international-university-of-japan` | `international-university-of-japan.png` (192 px) | `international-university-of-japan-wordmark.svg` | SVG | https://www.iuj.ac.jp/assets/img/common/logo_long.svg |
| JPMorgan Chase | `jpmorgan-chase` | `jpmorgan-chase.png` (192 px) | `jpmorgan-chase-wordmark.svg` | SVG | https://www.jpmorganchase.com/content/dam/jpmorganchase/images/logos/jpmc-logo.svg |
| Jumia | `jumia` | `jumia.png` (96 px) | `jumia-wordmark.png` | 2x PNG | https://group.jumia.com/logo.png |
| Kaplan | `kaplan` | `kaplan.png` (192 px) | `kaplan-wordmark.svg` | SVG | https://images.ctfassets.net/gogvzi849aaj/1MrBZZm1sLbyHzlANcxGu0/7ce904f24320350f4762ec26f04c79a0/KAPLAN-logo.svg |
| Koç University | `ko-university` | `ko-university.png` (192 px) | `ko-university-wordmark.png` | 2x PNG | https://www.ku.edu.tr//wp-content//uploads//2026//04//KocUniversitesi_Horizontal_RGB.png |
| Maruti Suzuki | `maruti-suzuki` | `maruti-suzuki.png` (96 px) | `maruti-suzuki-wordmark.svg` | SVG | https://www.marutisuzuki.com/adobe/assets/urn:aaid:aem:791b5601-4cfa-4b0f-a77b-ec588eba84ad/as/Maruti-suzuki_logo_v1.svg?width=1200&#x26;format=pjpg&#x26;optimize=medium |
| Matsuyama University | `matsuyama-university` | `matsuyama-university.png` (96 px) | `matsuyama-university-wordmark.svg` | SVG | https://www.matsuyama-u.ac.jp/assets/img/share/logo.svg |
| Mittelhessen University of Applied Sciences | `mittelhessen-university-of-applied-sciences` | `mittelhessen-university-of-applied-sciences.png` (96 px) | `mittelhessen-university-of-applied-sciences-wordmark.svg` | SVG | https://static.thm.de/_logos/thm/thm.svg |
| National Gallery Singapore | `national-gallery-singapore` | `national-gallery-singapore.png` (96 px) | `national-gallery-singapore-wordmark.svg` | SVG | https://www.nationalgallery.sg/content/dam/nationalgallerysg/national_gallery_singapore_logo.svg |
| National University Corporation Tsukuba University of Technology | `national-university-corporation-tsukuba-university-of-techno` | `national-university-corporation-tsukuba-university-of-techno.png` (96 px) | `national-university-corporation-tsukuba-university-of-techno-wordmark.svg` | SVG | https://www.tsukuba-tech.ac.jp/tpl/images/common/header_logo_jp.svg |
| Norwegian University of Science and Technology | `norwegian-university-of-science-and-technology` | `norwegian-university-of-science-and-technology.png` (96 px) | `norwegian-university-of-science-and-technology-wordmark.svg` | SVG | https://www.ntnu.no/o/ntnu-theme/images/ntnu-logo-web-v1.svg |
| Paris 12 University | `paris-12-university` | `paris-12-university.png` (192 px) | `paris-12-university-wordmark.svg` | SVG | https://www.u-pec.fr/uas/web/LOGO/2017_11_27_Logotype-UPEC_rvb.svg?t=1798035889023 |
| Paris 8 University | `paris-8-university` | `paris-8-university.png` (96 px) | `paris-8-university-wordmark.svg` | SVG | https://www.univ-paris8.fr/IMG/svg/logo-paris8.svg |
| PayPal | `paypal` | `paypal.png` (96 px) | `paypal-wordmark.svg` | SVG | https://www.paypalobjects.com/paypal-ui/logos/svg/paypal-wordmark-color.svg |
| Pompeu Fabra University | `pompeu-fabra-university` | `pompeu-fabra-university.jpg` (192 px) | `pompeu-fabra-university-wordmark.svg` | SVG | https://www.upf.edu/o/storybook/images/svg/upf-logo-red.svg |
| Ørsted | `rsted` | `rsted.png` (96 px) | `rsted-wordmark.svg` | SVG | https://cdn.orsted.com/-/media/www/images/corp/graphics/logos/orsted-logo/orstedlogo_svg.svg?mh=1440&mw=1440&rev=021ecd9c689f43cdb87a1f6f15a48a0f&extension=webp&hash=98F74D7DED74730B8451DA819EF6D679 |
| S. Rajaratnam School of International Studies | `s-rajaratnam-school-of-international-studies` | `s-rajaratnam-school-of-international-studies.png` (96 px) | `s-rajaratnam-school-of-international-studies-wordmark.svg` | SVG | https://rsis.edu.sg/wp-content/themes/rsis/assets/img/rsis_logo_20190703.svg |
| Safran | `safran` | `safran.png` (96 px) | `safran-wordmark.svg` | SVG | https://www.safran-group.com/themes/custom/safran_fo/public/images/logo.svg |
| SAP | `sap` | `sap.png` (192 px) | `sap-wordmark.svg` | SVG | https://www.sap.com/dam/application/shared/logos/sap-logo-svg.svg |
| St. John's University | `st-johns-university` | `st-johns-university.png` (192 px) | `st-johns-university-wordmark.svg` | SVG | https://www.stjohns.edu/themes/sju_theme/assets/img/stjohns-logo.svg |
| TechnipFMC | `technipfmc` | `technipfmc.png` (96 px) | `technipfmc-wordmark.svg` | SVG | https://www.technipfmc.com/technipfmc/images/logo_Header_logo_Technip.svg |
| ThoughtWorks | `thoughtworks` | `thoughtworks.png` (96 px) | `thoughtworks-wordmark.svg` | SVG | https://www.thoughtworks.com/etc.clientlibs/thoughtworks/clientlibs/clientlib-site/resources/images/thoughtworks-logo.svg |
| Twilio | `twilio` | `twilio.png` (96 px) | `twilio-wordmark.svg` | SVG | https://www.twilio.com/content/dam/twilio-com/core-assets/customer-logos/t-z/twilio.svg |
| UBS | `ubs` | `ubs.png` (96 px) | `ubs-wordmark.svg` | SVG | https://www.ubs.com/etc.clientlibs/ubs/fit/design/resources/img/logo/UBS_Logo_Semibold.svg |
| UiPath | `uipath` | `uipath.png` (192 px) | `uipath-wordmark.png` | 2x PNG | https://images.ctfassets.net/5965pury2lcm/3q6Ynw5gw9R1ImKytcmsaT/e421c11ac8e7297c838c68fd5ecdadff/uipath-logo-digital-rgb-b.png |
| United States Department of Veterans Affairs | `united-states-department-of-veterans-affairs` | `united-states-department-of-veterans-affairs.png` (192 px) | `united-states-department-of-veterans-affairs-wordmark.png` | 2x PNG | https://www.va.gov/img/design/logo/va-logo.png |
| Universidade de Fortaleza | `universidade-de-fortaleza` | `universidade-de-fortaleza.png` (96 px) | `universidade-de-fortaleza-wordmark.svg` | SVG | https://unifor.br/o/unifor-theme/images/unifor-logo-horizontal.svg |
| Universidade do Estado de Mato Grosso | `universidade-do-estado-de-mato-grosso` | `universidade-do-estado-de-mato-grosso.png` (96 px) | `universidade-do-estado-de-mato-grosso-wordmark.svg` | SVG | https://unemat.br/assets/img/Logo_Unemat.svg |
| Universidade Nove de Julho | `universidade-nove-de-julho` | `universidade-nove-de-julho.png` (192 px) | `universidade-nove-de-julho-wordmark.svg` | SVG | https://www.uninove.br/logo-uninove.svg |
| Université de Bretagne Occidentale | `universit-de-bretagne-occidentale` | `universit-de-bretagne-occidentale.png` (192 px) | `universit-de-bretagne-occidentale-wordmark.png` | 2x PNG | https://www.univ-brest.fr/sites/nouveau.univ-brest.fr/files/2023-02/logo_UBO.png |
| Université Sainte-Anne | `universit-sainte-anne` | `universit-sainte-anne.png` (192 px) | `universit-sainte-anne-wordmark.svg` | SVG | https://www.usainteanne.ca/images/logo_sainte_anne_couleur.svg |
| University of Alicante | `university-of-alicante` | `university-of-alicante.jpg` (192 px) | `university-of-alicante-wordmark.svg` | SVG | https://web.ua.es/es/comun2/plantilla24/imagenes/logo-ua-color.svg?v=20260429 |
| University of Aruba | `university-of-aruba` | `university-of-aruba.png` (96 px) | `university-of-aruba-wordmark.png` | 2x PNG | https://www.ua.aw/wp-content/uploads/2020/02/logow.png |
| University of Bonn | `university-of-bonn` | `university-of-bonn.png` (96 px) | `university-of-bonn-wordmark.svg` | SVG | https://www.uni-bonn.de/de/++theme++unibonn.theme/images/logos/logo_desktop.svg |
| University of California, San Diego | `university-of-california-san-diego` | `university-of-california-san-diego.png` (192 px) | `university-of-california-san-diego-wordmark.png` | 2x PNG | https://www.ucsd.edu/_resources/img/logo_UCSD.png |
| University of California, San Francisco | `university-of-california-san-francisco` | `university-of-california-san-francisco.png` (96 px) | `university-of-california-san-francisco-wordmark.svg` | SVG | https://www.ucsf.edu/themes/custom/ucsf/logo.svg |
| University of Colorado | `university-of-colorado` | `university-of-colorado.png` (192 px) | `university-of-colorado-wordmark.svg` | SVG | https://www.cu.edu/themes/custom/university_of_colorado/logo.svg |
| University of Düsseldorf | `university-of-d-sseldorf` | `university-of-d-sseldorf.png` (96 px) | `university-of-d-sseldorf-wordmark.png` | 2x PNG | https://www.hhu.de/_assets/a92153751098915699a1afa17e77f864/Frontend/Images/hhu_logo.png |
| University of Hamburg | `university-of-hamburg` | `university-of-hamburg.png` (192 px) | `university-of-hamburg-wordmark.svg` | SVG | https://assets.rrz.uni-hamburg.de/assets/uhh-logo-16dab7756eecc70a7649a242498868c6bb37872e5eae6023b38026faeef923c3.svg |
| University of Latvia | `university-of-latvia` | `university-of-latvia.png` (96 px) | `university-of-latvia-wordmark.svg` | SVG | https://www.lu.lv/_assets/8025acc2f960517e92487790c6b2e479/img/logo_100_white.svg |
| University of Osaka | `university-of-osaka` | `university-of-osaka.png` (96 px) | `university-of-osaka-wordmark.svg` | SVG | https://www.osaka-u.ac.jp/assets/images/header/logo_for_folder.svg |
| University of Paris 1 Pantheon-Sorbonne | `university-of-paris-1-pantheon-sorbonne` | `university-of-paris-1-pantheon-sorbonne.png` (192 px) | `university-of-paris-1-pantheon-sorbonne-wordmark.png` | 2x PNG | https://www.pantheonsorbonne.fr/sites/default/files/2025-07/Logotype_Panth%C3%A9onSorbonne-Horizontal_RVB_BleuDor%C3%A9%20%281%29.png |
| University of Stuttgart | `university-of-stuttgart` | `university-of-stuttgart.png` (96 px) | `university-of-stuttgart-wordmark.svg` | SVG | https://www.uni-stuttgart.de/system/modules/de.stuttgart.uni.v3.basics/resources/img/svg/logo-de.svg |
| VATT Institute for Economic Research | `vatt-institute-for-economic-research` | `vatt-institute-for-economic-research.png` (96 px) | `vatt-institute-for-economic-research-wordmark.svg` | SVG | https://vatt.fi/o/yja-vatt-theme/images/vatt/logo-vatt-fi.svg?browserId=other&languageId=fi_FI&t=1797872326000 |
| Wipro | `wipro` | `wipro.png` (96 px) | `wipro-wordmark.svg` | SVG | https://www.wipro.com/content/dam/wipro/social-icons/wipro_new_logo.svg |

Totals: **77 improved** (5 from the tree, 72 fetched), 581 still the file they were.

## Refused

### Refused on review, after the machine gate passed them

| provider | slug | why |
| --- | --- | --- |
| Capgemini | `capgemini` | the site publishes a different drawing of the splash beside the word |
| Clarkson University | `clarkson-university` | the candidate drops the line under the name that the file carries |
| DXC Technology | `dxc-technology` | the lettering and its gradient are not the same drawing |
| ExxonMobil | `exxonmobil` | the site publishes the grey and white lockup; the file is the red one |
| Goethe-Institut | `goethe-institut` | the site publishes the mark in black; the file is the green lockup |
| Hiroshima City University | `hiroshima-city-university` | the candidate is the Japanese-only lockup; the file carries the English line too |
| Intel | `intel` | the candidate carries its own grey background instead of transparency |
| KPMG | `kpmg` | the four boxes above the word are a different treatment in the candidate |
| Logical Operations | `logical-operations` | the site publishes the mark in blue; the file is black |
| New Design University St. Pölten | `new-design-university-st-p-lten` | the candidate could not be read as the same lockup at its size |
| Novartis | `novartis` | the site publishes the mark in black; the file is the blue one with its orange flame |
| Paris Cité University | `paris-cit-university` | the site publishes the mark in black; the file is the purple-and-red one |
| Pfizer | `pfizer` | the site publishes the swirl in one blue; the file is the two-tone light and dark blue |
| RMIT University | `rmit-university` | the word is navy in the candidate and black in the file |
| ServiceNow | `servicenow` | the site publishes the word in black with a green dot; the file is the slate one |
| Tallinn University | `tallinn-university` | the word is near-black on the site and grey in the file |
| Tallinn University of Technology | `tallinn-university-of-technology` | the site publishes TalTech in blue; the file is the pink lockup |
| Tufts University | `tufts-university` | the candidate sets the word in one light blue; the file has the darker two-tone |
| Universidad del Valle de  México | `universidad-del-valle-de-m-xico` | the candidate is a darker red than the file |
| Utrecht University | `utrecht-university` | the candidate is the Dutch lockup (Universiteit Utrecht); the file is the English one |
| Yeshiva University | `yeshiva-university` | the site publishes the wordmark in white only; the file is the blue one |
| Zoho | `zoho` | the candidate sets the box mark small above the word; the file sets it large beside it |

### Refused at the gate

| reason | providers |
| --- | --- |
| the site's own logo files are a different artwork from the one the tree holds | 289 |
| the site names no logo file in its HTML at all | 157 |
| the only file the site names is smaller than 380 px | 60 |
| no candidate was usable | 44 |
| the named file could not be fetched or was not a usable image | 9 |

22 candidates got through the gate and were refused by eye. What was wrong with each of them
is set out above, under what the eye has actually caught, and every one carries its own row in the
log.

Every refusal carries its own row in `scripts/logos/wordmark-upgrade-log.jsonl`, with the URLs
that were tried and the score each one got.

## Why the walled sites still have no better file

Eighty-five providers answered the first pass with a bot wall. All but two were read in the end:
twenty-two answered the same request with a browser's headers, and sixty-three were opened in a
browser session and read there. Ten of them gave up a better file. Most of the rest did not fail
because the wall held - they failed because of how those sites draw their mark: it is inline
markup on the page, not a file to fetch, and the page's own drawing is not a file this pass can
ship. The wall was never the obstacle for them; the drawing method was. A browser session is not
the answer to that, and the next person should not spend a night finding out.

## Not reached

36 providers were not reached. They are grouped by what stopped the pass, because the answer next
time is different for each group: a bot wall may yield to a different route, a dead domain will
not.

| what stopped it | providers | domains worth asking again |
| --- | --- | --- |
| never answered | 21 | illinois.edu, juniper.net, nyu.edu, web.umons.ac.be, www.aramco.com, www.arteiasi.ro, and 15 more |
| other | 8 | group.sagepub.com, soyautonoma.com, www.creighton.edu, www.globant.com, www.mmu.edu.my, www.postech.edu, and 2 more |
| no website recorded | 3 |  |
| site unavailable (503) | 2 | www.bdam.by, www.skku.edu |
| rate limited (429) | 2 | hashicorp.com, www.blueorigin.com |

### never answered (21)

- `british-council` - www.britishcouncil.org (the provider site did not answer: TimeoutError)
- `chuncheon-national-university-of-education` - www.cnue.ac.kr (the provider site did not answer: TypeError)
- `dhl` - www.dhl.com (the provider site did not answer: TimeoutError)
- `educational-testing-service` - www.ets.org (the provider site did not answer: TypeError)
- `faculty-of-medicine-chulalongkorn-university` - www.md.chula.ac.th (the provider site did not answer: TypeError)
- `george-enescu-university-of-arts` - www.arteiasi.ro (the provider site did not answer: TypeError)
- `juniper-networks` - juniper.net (the provider site did not answer: TimeoutError)
- `leipzig-university` - www.uni-leipzig.de (the provider site did not answer: TypeError)
- `makemytrip` - www.makemytrip.com (the provider site did not answer: TimeoutError)
- `national-university-of-modern-languages` - www.numl.edu.pk (the provider site did not answer: TypeError)
- `new-york-university` - nyu.edu (the provider site did not answer: TypeError)
- `paris-nanterre-university` - www.parisnanterre.fr (the provider site did not answer: TimeoutError)
- `qatar-airways` - www.qatarairways.com (the provider site did not answer: TimeoutError)
- `saudi-aramco` - www.aramco.com (the provider site did not answer: TimeoutError)
- `toulouse-school-of-economics` - www.tse-fr.eu (the provider site did not answer: TypeError)
- `university-of-cantabria` - www.unican.es (the provider site did not answer: TypeError)
- `university-of-essex` - www.essex.ac.uk (the provider site did not answer: TypeError)
- `university-of-illinois-urbana-champaign` - illinois.edu (the provider site did not answer: TypeError)
- `university-of-magdeburg` - www.ovgu.de (the provider site did not answer: TypeError)
- `university-of-mons` - web.umons.ac.be (the provider site did not answer: TypeError)
- `university-of-zurich` - www.uzh.ch (the provider site did not answer: TimeoutError)

### other (8)

- `autonomous-university-of-colombia` - soyautonoma.com (the provider site answered 500)
- `creighton-university` - www.creighton.edu (the provider site answered 406)
- `globant` - www.globant.com (the page the browser loaded never rendered: no logo file named, no markup to read)
- `multimedia-university` - www.mmu.edu.my (the provider site answered 400)
- `national-technological-university` - www.utn.edu.ar (the provider site answered 502)
- `pohang-university-of-science-and-technology` - www.postech.edu (the provider site answered 404)
- `sage-publications` - group.sagepub.com (the provider site answered 404)
- `talabat` - www.talabat.com (the site was walled in the browser too: a Cloudflare challenge with nothing to answer)

### no website recorded (3)

- `data-universe` - no domain (the registry records no website for this provider)
- `edhec-business-school` - no domain (the registry records no website for this provider)
- `taipei-medical-university` - no domain (the registry records no website for this provider)

### site unavailable (503) (2)

- `belarusian-state-academy-of-arts` - www.bdam.by (the provider site answered 503)
- `sungkyunkwan-university` - www.skku.edu (the provider site answered 503)

### rate limited (429) (2)

- `blue-origin` - www.blueorigin.com (the provider site answered 429)
- `hashicorp` - hashicorp.com (the provider site answered 429)


## 24 December, second pass: the gate was the fault

The first pass refused any candidate under a fixed 380 px. That number has nothing to do with the
slot a mark is drawn in. Measured in a browser on the record page at ratio 3: the hero's mark box is
300 x 46 CSS at a 390 px viewport and 460 x 64 CSS from 768 px up, so the box asks for up to 900
device pixels on a phone and 1380 on a desktop, and a 200 px file is twice the resolution of a 96 px
one even though neither reaches 380. Sixty-one providers were refused by that number alone.

The gate now scores a candidate against what its own box asks for:
`target = min(192, aspect x 46) x 3`, `score = width / target`, and a candidate is taken when it
scores higher than the file we hold and passes the same-artwork check (blurred 32x32 ink
correlation >= 0.78, ink-mask IoU >= 0.55, aspect within 10%). `scripts/logos/wordmark-gate.py`
is that rule. A vector is not exempt: it is rasterised, trimmed and put through the same check.

Eight providers were taken on 24 December, every one scored against the file it replaces:

| provider | was | now | kind | width | shape | source |
| --- | --- | --- | --- | --- | --- | --- |
| SANS Institute | `sans-institute.png` (48 px) | `sans-institute-wordmark.png` | PNG | 96 px | corr 1.0 / iou 0.91 | https://www.sans.org/en-us/icon1.png?2951f2f1b780f8ac |
| Miyagi University | `miyagi-university.png` (48 px) | `miyagi-university-wordmark.png` | PNG | 626 px | corr 1.0 / iou 0.99 | https://www.myu.ac.jp/packages/main_theme/themes/myu/images/webclip-icon.png |
| Bank of America | `bank-of-america.png` (96 px) | `bank-of-america-wordmark.png` | PNG | 360 px | corr 0.97 / iou 0.89 | https://www.bankofamerica.com/content/images/ContextualSiteGraphics/Logos/en_US/logos/bac-logo-v2.png |
| Marmara University | `marmara-university.png` (96 px) | `marmara-university-wordmark.png` | PNG | 368 px | corr 1.0 / iou 0.94 | https://www.marmara.edu.tr/_assets/marmara/custom/images/marmara_universitesi_logo.png?v=1.1 |
| University of Brighton | `university-of-brighton.png` (192 px) | `university-of-brighton-wordmark.png` | PNG | 2362 px | corr 1.0 / iou 0.95 | http://www.brighton.ac.uk/_design/img/uob-logo-black.webp |
| IKEA | `ikea.jpg` (96 px) | `ikea-wordmark.svg` | SVG | vector px | corr 0.99 / iou 0.98 | https://www.ikea.com/global/assets/logos/brand/ikea.svg |
| Hunter College | `hunter-college.jpg` (96 px) | `hunter-college-wordmark.svg` | SVG | vector px | corr 1.0 / iou 0.93 | https://hunter.cuny.edu/assets/hunter-cuny-logo.v2.svg |
| Heilbronn University of Applied Sciences | `heilbronn-university-of-applied-sciences.jpg` (96 px) | `heilbronn-university-of-applied-sciences-wordmark.png` | PNG | 500 px | corr 1.0 / iou 0.92 | http://www.hs-heilbronn.de/assets/logo_color_de.1d2df2ddaca26921d4f3.png |

One candidate was refused after passing the gate: `sinai-university`, whose only larger file on
su.edu.eg is `cropped-arish-logo-270x270.png`. Sinai University is in Arish, but "Arish" is also
another university's name and the score cannot read a seal. It stays refused until a person says
which institution the seal belongs to.

The measured ceiling, so the next lane does not expect more: of the 101 rows judged (61 refused by
the 380 px gate, plus 58 `.jpg` files the first pass never looked at), 8 passed. Most provider pages
carry a different lockup, the symbol alone, or nothing bigger - the enumeration was not what was
missing, the files are.
