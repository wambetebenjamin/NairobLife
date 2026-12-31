#!/usr/bin/env python3
"""Build the Nairobi environment reference pack (standard library + optional reportlab/Pillow)."""
from __future__ import annotations

import csv
import html
import json
import os
import shutil
from pathlib import Path
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/environment/reference'
IMAGES = OUT / 'images'
SHEETS = OUT / 'sheets'
BASELINE = ROOT / 'docs/environment/screenshots/before'


def google(query):
    return 'https://www.google.com/search?' + urlencode({'tbm': 'isch', 'q': query})


def license_url(license):
    if 'CC0' in license: return 'https://creativecommons.org/publicdomain/zero/1.0/'
    if 'Public domain' in license: return 'https://commons.wikimedia.org/wiki/Commons:Copyright_tags#Public_domain'
    for kind in ('by-sa', 'by'):
        if kind == 'by-sa' and 'BY-SA' in license:
            return 'https://creativecommons.org/licenses/by-sa/' + next((v for v in ('4.0','3.0','2.0') if v in license), '4.0') + '/'
        if kind == 'by' and 'BY ' in license:
            return 'https://creativecommons.org/licenses/by/' + next((v for v in ('4.0','3.0','2.0') if v in license), '4.0') + '/'
    return ''


def commons(name, author='', license='', local='', note='', view=''):
    url = 'https://commons.wikimedia.org/wiki/File:' + quote(name.replace(' ', '_'), safe='()_,.-')
    license = license or 'Verify file-page licence'
    return dict(view=view, label=name, url=url, original='https://commons.wikimedia.org/wiki/Special:Redirect/file/' + quote(name.replace(' ', '_'), safe='()_,.-'), author=author, license=license, license_url=license_url(license), local=local, note=note, kind='Commons')


def web(label, url, note='', local='', author='', license='Rights unverified; reference link only'):
    return dict(label=label, url=url, original='', author=author, license=license, license_url=license_url(license), local=local, note=note, kind='External')


def search(query, note='Search target; select and verify the actual photograph and licence.'):
    return dict(label=query, url=google(query), original='', author='', license='Not verified', license_url='', local='', note=note, kind='Search')


def ref(view, query, source=None):
    source = source or search(query)
    return dict(source, view=view, query=query, google=google(query))


def sheet(slug, title, group, size, colors, material, roof, windows, notes, front, side, aerial, extras=(), evidence=''):
    refs = [ref('Front / entrance', front[0], front[1] if len(front)>1 else None), ref('Side / oblique', side[0], side[1] if len(side)>1 else None), ref('Aerial / top-down', aerial[0], aerial[1] if len(aerial)>1 else None)]
    refs += [ref(label, query, source) for label, query, source in extras]
    return dict(slug=slug, title=title, group=group, size=size, colors=colors, material=material, roof=roof, windows=windows, notes=notes, refs=refs, evidence=evidence)


KICC = commons('KICC-.JPG', 'K.Gituma (Mwenjew)', 'CC BY-SA 3.0', 'docs/environment/reference/images/kicc.jpg', 'Existing reference; resized/recompressed by earlier repository work.')
KICC07 = commons('Kenyatta International Convention Centre 07.jpg', 'Francis Akuka for Wikimedia Foundation', 'CC0 1.0', 'docs/environment/reference/images/kicc-cc0.jpg', 'Daylight, complex and tower; frame is a three-quarter view.')
TIMES01 = commons('Times Tower (Nairobi, Kenya) 01.JPG', 'Ruslik0', 'CC BY-SA 4.0', 'docs/environment/reference/images/times-front.jpg', 'Street-level front/oblique in daylight.')
TIMES02 = commons('Times Tower (Nairobi, Kenya) 02.JPG', 'Ruslik0', 'CC BY-SA 4.0', 'docs/environment/reference/images/times-side.jpg', 'Elevated view from KICC; not strictly overhead.')
SKY = commons('Nairobi showing KICC Times Tower and City Hall.jpg', 'Arthur Buliva', 'CC BY-SA 3.0', 'docs/environment/reference/images/cbd-skyline.jpg', 'Elevated skyline context, not an orthographic plan.')
PARL = commons('Parliament Buildings, Nairobi, Kenya-21April2010.jpg', 'Jorge Láscar', 'CC BY-SA 2.0', 'docs/environment/reference/images/parliament-front.jpg', 'Exterior with clock tower; daylight.')
CLOCK = commons('Kenyan Parliament (950695442).jpg', 'DEMOSH', 'CC BY 2.0', 'docs/environment/reference/images/parliament-clock.jpg', 'Clock tower photographed in daylight, 28 July 2007.')
ARCH = commons('Lascar Kenya National Archives building (4540823420).jpg', 'Jorge Láscar', 'CC BY 2.0', 'docs/environment/reference/images/archives-front.jpg', 'Daylight street elevation; exact file verified.')
ARCHSIDE = commons('The National Archive Building as seen from Tom Mboya Avenue.jpg', 'Endesia94', 'CC BY-SA 4.0', note='Street-level view from Tom Mboya Avenue; verify orientation against OSM.')
COURT = commons('Kenya High Court.JPG', 'Wing', 'CC BY-SA 3.0', 'docs/environment/reference/images/supreme-court.jpg', 'Old Law Courts/Supreme Court; daylight; 10 January 2011.')
KENCOM = commons('Kencom House, Nairobi.jpg', 'DesiBoy101', 'CC BY 4.0', 'docs/environment/reference/images/kencom-house.jpg', 'Moi Avenue elevation; 9 August 2025.')
KENCOMOLD = commons('Kencom house.jpg', 'Stephen', 'CC BY-SA 3.0', note='Older daylight view from Moi Avenue; compare signage only, do not reproduce logos.')
LONRHO = commons('Lonrho House.jpg', 'Rotsee2', 'CC BY-SA 3.0', 'docs/environment/reference/images/lonrho.jpg', 'Street-level tower reference.')
ANNIVERSARY = commons('Anniversery towers.jpg', 'Rotsee2', 'CC BY-SA 3.0', 'docs/environment/reference/images/anniversary.jpg', 'Exact Commons filename is misspelled.')
CITYHALL = commons('Nairobi city hall.jpg', 'Jorge Láscar', 'CC BY-SA 2.0', 'docs/environment/reference/images/city-hall.jpg', 'Historic City Hall and clock tower.')
OLDSTATION = commons('Nairobi Railway Station entrance.jpg', 'Caligula / Michael Branz', 'CC BY 2.0', 'docs/environment/reference/images/old-station.jpg', 'Commons entrance photo.')
PLATFORM = commons('Nairobi Terminus - platform.jpg', 'Macabe5387', 'CC BY-SA 4.0', 'docs/environment/reference/images/sgr-platform.jpg', 'Platform and train, 18 May 2019; daylight.')
SGRSTATION = commons('Nairobi SGR Train Station.jpg', 'Ravi Dwivedi', 'CC BY-SA 4.0', 'docs/environment/reference/images/sgr-terminus.jpg', 'Nairobi Terminus, Syokimau, 10 September 2024; elevated platform context, not an exterior side elevation.')
SGREXTERIOR = commons('Nairobi Terminus.jpg', 'Macabe5387', 'CC BY-SA 4.0', 'docs/environment/reference/images/sgr-exterior.jpg', 'Exterior; 29 December 2018.')
OLDTRAIN = commons('Train at the old Nairobi Railway stations.jpg', 'Erasmus Kamugisha', 'CC BY-SA 4.0', 'docs/environment/reference/images/old-train.jpg', 'Old CBD station train, not SGR.')
KASARANI = commons('Inside the Kasarani Stadium.jpg', 'Endesia94', 'CC BY-SA 4.0', 'docs/environment/reference/images/kasarani-interior.jpg', 'Interior; 9 February 2019. Check current seating/renovations separately.')
KASARANIFRONT = commons('A few minutes before the match, Kasarani, Nairobi.jpg', 'Eriksson1904', 'CC BY-SA 4.0', 'docs/environment/reference/images/kasarani-front.jpg', 'Gates and exterior; 9 February 2019; not a current-renovation reference.')
ICEA = web('Nairobi City, ICEA Building, September 2013.jpg', 'https://en.wikipedia.org/wiki/File:Nairobi_City,_ICEA_Building,_September_2013.jpg', 'Late afternoon; Fogova; 13 September 2013. GFDL 1.2+ also offered; this pack selects CC BY-SA 3.0.', author='Fogova', license='CC BY-SA 3.0')
ICEA['original'] = 'https://en.wikipedia.org/wiki/Special:Redirect/file/Nairobi_City,_ICEA_Building,_September_2013.jpg'
NYAYO = commons('Nyayo stadium.jpg', 'Rotsee2', 'CC BY-SA 3.0', 'docs/environment/reference/images/nyayo.jpg', 'Daylight exterior/interior context; 25 January 2009; check modern renovations.')
KARURA = commons('Karura Forest Nairobi 06.JPG', 'Ninaras', 'CC BY 4.0', 'docs/environment/reference/images/karura-waterfall.jpg', 'Waterfall in Karura; 26 April 2015.')
KARURATREES = commons('Karura Forest, Nairobi (53550853911).jpg', 'Ninara', 'CC BY 2.0', 'docs/environment/reference/images/karura-trees.jpg', 'Karura forest context, 2023; verify exact road and canopy view.')
UHURU = commons("Nairobi's skyline from Uhuru Park.jpg", 'Jorge Láscar', 'CC BY 2.0', 'docs/environment/reference/images/uhuru-skyline.jpg', 'Skyline context from Uhuru Park; 25 March 2009.')
GIRAFFE = commons('A lone giraffe in Nairobi National Park.jpg', 'Mkimemia', 'CC BY-SA 3.0', 'docs/environment/reference/images/giraffe-skyline-haze.jpg', 'Existing repository reference; resized/recompressed; skyline and animal scale context.')
SAVANNA = commons('Nairobi Skyline Savannah Kenya May19 R1600687.jpg', 'Timothy A. Gonsalves', 'CC BY-SA 4.0', 'docs/environment/reference/images/skyline-savannah-overcast.jpg', 'Existing repository reference; resized/recompressed; overcast counter-reference.')
ACACIA = commons('Acacia tree in Amboseli National Park.jpg', 'Skymani87', 'CC BY-SA 4.0', 'docs/environment/reference/images/acacia-tree.jpg', 'Comparable Kenyan acacia silhouette, not a Nairobi photograph; resized/recompressed in repository.')
MAMA = commons('Mama Mboga Local Seller.jpg', 'Rayankobz', 'CC BY-SA 4.0', 'docs/environment/reference/images/mama-mboga.jpg', 'Nairobi produce seller; image includes a seller; use for prop context, not as a game texture.')
MKOKO = commons('Human pushed cart (mkokoteni).jpg', 'Kimathinjoki', 'CC BY-SA 4.0', 'docs/environment/reference/images/mkokoteni.jpg', 'Kenyan handcart; verify if Nairobi-specific view is needed.')
MATATU = commons('Blue Matatu with colourful graphiti.jpg', 'Tmaokisa / Tumo Maokisa', 'CC BY-SA 4.0', 'docs/environment/reference/images/matatu-graffiti.jpg', 'Daylight graffiti reference; not necessarily a 14-seater; 4 February 2020.')
BODA = commons('Boda boda 5.jpg', 'Elkanah254', 'CC BY-SA 4.0', 'docs/environment/reference/images/boda.jpg', 'Nairobi boda; 19 March 2020. Check vest/helmet detail separately.')
SGRTRAIN = commons('New SGR train Nairobi.jpg', 'Erasmus Kamugisha', 'CC BY-SA 4.0', 'docs/environment/reference/images/sgr-train.jpg', 'Madaraka Express at Mombasa Terminus, bound for Nairobi; 7 June 2017.')
SGRVIADUCT = commons('Intrusive SGR Railway in Nairobi National Park.jpg', 'Kamweti Mutu', 'CC BY-SA 2.0', 'docs/environment/reference/images/sgr-viaduct.jpg', 'Nairobi National Park; 14 January 2019; elevated landscape context.')
TOM = commons('Tom Mboya Monument.jpg', 'Stephenwanjau', 'CC BY-SA 3.0', 'docs/environment/reference/images/tom-mboya.jpg', 'Moi Avenue, 26 February 2012.')
DEDAN = commons('Statue of Dedan Kimathi Nairobi, Kenya.jpg', 'Murungaru', 'Public domain (author dedication)', 'docs/environment/reference/images/dedan-kimathi.jpg', 'Nairobi; July 2007.')
TELEPOSTA = commons('Teleposta Towers 1.jpg', 'Rotsee2', 'CC BY-SA 3.0', 'docs/environment/reference/images/teleposta.jpg', 'Nairobi; 16 January 2009.')
GIRAFFECENTRE = commons('Giraffe Center, Nairobi.jpg', 'Sdkb', 'CC BY-SA 4.0', 'docs/environment/reference/images/giraffe-centre.jpg', 'Giraffe Centre feeding area; 10 August 2025; animals dominate, not an exterior elevation.')
GIRAFFEENTRANCE = commons('Giraffe Center, Nairobi, Kenya.jpg', 'Ravi Dwivedi', 'CC BY-SA 4.0', note='Entrance sign; independent attribution in the sources register (Maploco).')

DATA = [
 sheet('kicc-tower','KICC tower','01 · CBD','105 m published; 32 storeys; footprint from OSM', ['#A66B46','#B9835B','#26343B','#C3BDB0'], 'Exposed/painted concrete, terracotta-toned bands, dark glazing','Wide circular helipad cap; narrow service crown above where visible','Repeated horizontal bands with recessed dark glazing; cylindrical vertical rhythm','Use the 105 m landmark height only for the tower; do not confuse the large podium footprint with the tower shaft. No real logos.',('Nairobi KICC tower front daylight Harambee Avenue Kenya',KICC07),('Nairobi KICC tower side daylight concrete terracotta facade',KICC),('Nairobi KICC tower aerial top down roof helipad drone',web('KICC rooftop context','https://wilveetours.com/kicc-rooftop','Roof access and visual context; licence unverified.')),evidence='KICC: Wikimedia category and Wikipedia (105 m / 32 storeys); OSM zone data has a 105 m tower component.'),
 sheet('kicc-helipad','KICC helipad','01 · CBD','~25–35 m deck diameter (estimate); 105 m tower height published', ['#B0ABA0','#D8D1BE','#4A4A43','#E4DECD'], 'Concrete deck, metal railing, painted landing markings','Circular saucer, raised rim and rail; H marking if visibly present','No facade windows on the deck; tower glazing below','Use a true top-down plan if available; rooftop panorama is not a roof plan. Do not block access paths.',('KICC Nairobi helipad front rim railing daytime rooftop',web('KICC rooftop','https://victormatara.com/kicc-helipad-rooftop-entry-charges/','Rooftop access reference; photo rights unverified.')),('KICC Nairobi helipad side circular rim from adjacent building daytime',None),('KICC Nairobi helipad top down H marking circular roof aerial drone',None)),
 sheet('kicc-podium','KICC amphitheatre / podium','01 · CBD','~12–20 m amphitheatre/podium height (estimate); complex footprint from OSM', ['#B98052','#C49A6B','#D5C8AF','#3A3B37'], 'Concrete, terracotta roof/facade, dark glazing','Conical amphitheatre roof, radial segmentation; flat podium wings','Lower glazing bands and recessed doors; not a second tower','Separate this from the tower and preserve the KICC footprint; identify which cone/wing is visible before modeling.',('Nairobi KICC amphitheatre podium front entrance daytime',commons('The Kenyatta International Convention Centre Amphitheatre.jpg',note='Commons file; licence/author must be confirmed at the file page.')),('Nairobi KICC amphitheatre podium side cone radial roof daytime',None),('Nairobi KICC amphitheatre podium aerial top down roof fan',None)),
 sheet('times-tower','Times Tower','01 · CBD','140 m published; 33/38 storey figures conflict by source; footprint from OSM', ['#A9A99D','#717974','#334B53','#C6BFAE'], 'Concrete piers, grey stone/panels, dark glazing','Stepped crown, service roof and mechanical elements','Two dominant vertical glazing strips with horizontal mullions; check each face','Street and elevated views are present. True top-down roof plan still needs selection.',('Nairobi Times Tower front Haile Selassie Avenue daytime',TIMES01),('Nairobi Times Tower side facade from KICC rooftop daytime',TIMES02),('Nairobi Times Tower aerial top down roof crown Haile Selassie Avenue',search('Nairobi Times Tower aerial top down roof crown Haile Selassie Avenue')),evidence='Wikimedia category / Wikipedia list 140 m; source texts disagree on floor count.'),
 sheet('parliament','Parliament Buildings','01 · CBD','Main block ~13 m in OSM; clock tower separately mapped at 40 m', ['#D2C6AC','#A79B81','#58604D','#293D35'], 'Stone/painted concrete; darker trim','Low hipped/pitched roof sections and separate clock tower','Repeated rectangular ground/upper openings; symmetrical civic frontage','Keep Parliament and its clock tower separate; do not replace it with the new Parliament Tower.',('Nairobi Kenya Parliament Buildings front daytime clock tower',PARL),('Nairobi Parliament Buildings side facade Uhuru Park daytime',commons('Parliament Buildings, Nairobi, Kenya -entrance-15April2010.jpg',note='Commons entrance; licence/author must be checked.')),('Nairobi Parliament Buildings aerial top down roof clock tower Uhuru Park',None)),
 sheet('parliament-clock','Parliament Clock Tower','01 · CBD','40 m in OSM (verify architectural reference)', ['#D4C8AE','#827D68','#212D29','#E8DEBD'], 'Stone/concrete, dark clock face','Pyramidal or steep cap; inspect source before modeling','Clock faces and narrow vertical openings','Distinct from City Hall clock tower. Do not assume matching cap/clock proportions.',('Nairobi Parliament clock tower front clock face daytime',CLOCK),('Nairobi Parliament clock tower side profile daytime',PARL),('Nairobi Parliament clock tower aerial top down cap roof',None)),
 sheet('supreme-court','Supreme Court / old Law Courts','01 · CBD','3 floors plus basement; ~14–18 m estimated (official description)', ['#D3C9B2','#A79B81','#4E5045','#E4DDC9'], 'Neo-classical stone/concrete, columns, dark metal','Low roof behind parapet; central pediment/portico; verify silhouette','Tall rectangular openings, regularly spaced; column rhythm dominates','City Hall Way/City Square; Hamilton Fountain outside main entrance. Not the Milimani Law Courts.',('Nairobi Supreme Court old Law Courts front columns City Hall Way daytime',COURT),('Nairobi Supreme Court old Law Courts side elevation City Hall Way daytime',web('Supreme Court building','https://supremecourt.judiciary.go.ke/our-services/service-2/','Official architectural description; photo rights unverified.')),('Nairobi Supreme Court old Law Courts aerial top down roof City Square',None),evidence='Official Judiciary: 1929 design by Sir Herbert Baker, built 1931, three floors plus basement.'),
 sheet('city-hall','Nairobi City Hall','01 · CBD','Main historic complex ~15–25 m estimate; annex separately mapped; clock ~50 m (historical source)', ['#D8CEB4','#AA9F85','#505B53','#E5DDCA'], 'Stone/concrete, masonry trim','Low civic roofline; distinct tall clock tower; annex is separate','Repeated rectangular windows and strong horizontal bands','Keep historic City Hall, clock tower and annex distinct; do not invent a single monolithic footprint.',('Nairobi City Hall front clock tower daytime Wikimedia Commons',CITYHALL),('Nairobi City Hall side facade annex daytime',None),('Nairobi City Hall aerial top down roof clock tower Nairobi',SKY),evidence='Jorge Láscar Commons file describes a 165 ft historic clock tower and a separate 1981 13-storey annex.'),
 sheet('archives','Kenya National Archives','01 · CBD','~8–12 m estimate; OSM named building 7.6 m (check external scale)', ['#C5BFAE','#8D8A7D','#514F46','#DDD6C3'], 'Weathered stone/concrete, dark metal, masonry','Low flat/stepped parapet roof; rooftop plant visible in some views','Symmetrical rectangular windows, a deep columned portico and strong horizontal cornices','Baseline currently faces an unrecognisable blank wall; preserve OSM footprint and add authentic facade detail without moving the building.',('Nairobi Kenya National Archives Moi Avenue front daytime',ARCH),('Nairobi Kenya National Archives Tom Mboya Street side facade daytime',ARCHSIDE),('Nairobi Kenya National Archives aerial top down roof Moi Avenue',web('Archives aerial photo','https://www.kenyans.co.ke/news/112700-what-you-will-find-inside-kenya-national-archives','Article contains an aerial photo; rights unverified.'))),
 sheet('tom-mboya','Tom Mboya monument','01 · CBD','~3–4 m total including pedestal (estimate)', ['#665B43','#8E8063','#3A352C','#B3A78C'], 'Bronze/metal figure; stone or concrete plinth','Human statue; inspect head, posture and base','Not applicable: sculpted figure and plinth','Public monument; do not reproduce a real sponsor/logo. Preserve pose and location near Moi Avenue/Archives.',('Nairobi Tom Mboya Monument front statue Moi Avenue daytime',TOM),('Nairobi Tom Mboya Monument side rear statue Moi Avenue daytime',commons('Tom Mboya Monument, Moi Avenue, Nairobi (rear).jpg',note='Rear file listed by Commons; confirm licence.')),('Nairobi Tom Mboya Monument aerial top down plinth Hilton Park',None)),
 sheet('dedan-kimathi','Dedan Kimathi statue','01 · CBD','~3–4 m including plinth (estimate)', ['#695E47','#927F59','#33332D','#B4A987'], 'Bronze/metal figure; stone/concrete plinth','Human statue and pedestal','Not applicable: sculpted figure and base','Separate from Tom Mboya; near Kimathi Street / Hilton. Model silhouette only after references.',('Nairobi Dedan Kimathi statue front Kimathi Street daytime',DEDAN),('Nairobi Dedan Kimathi statue side profile Kimathi Street daytime',None),('Nairobi Dedan Kimathi statue aerial top down base Kimathi Street',None)),
 sheet('kencom-house','Kencom House','01 · CBD','~38 m OSM named building; verify whether source height includes roof', ['#C8B78D','#A08A62','#383D3A','#738879'], 'Sculpted concrete frame, stone/painted panels, dark glazing','Stepped roof and parapet; rooftop services; rounded/angled corner','Repeated oval-ended recessed openings and strong horizontal bands; sculpted corner and small vertical windows','Keep separate from Kencom Stage and Hilton; replace commercial branding with invented signs only.',('Nairobi Kencom House front Moi Avenue City Hall Way daytime',KENCOM),('Nairobi Kencom House side facade Moi Avenue City Hall Way daytime',KENCOMOLD),('Nairobi Kencom House aerial top down rooftop Nairobi CBD',None)),
 sheet('hilton','Hilton Nairobi','01 · CBD','~60–70 m estimate; 20 floors reported; OSM named building 14.4 m (verify)', ['#D3C6A8','#9A8C72','#34434A','#C2BCA8'], 'Concrete cylindrical tower; dark glazing','Flat circular crown with rooftop equipment','Repeated horizontal balcony/window bands around a round plan','Hilton has a round tower; do not confuse with KICC or Kencom. Preserve OSM position and footprint.',('Nairobi Hilton hotel front circular tower Mama Ngina Street daytime',commons('Lascar The Hilton Nairobi hotel (4540821814).jpg',note='Commons file; licence/author must be confirmed.')),('Nairobi Hilton hotel side cylindrical tower daytime',commons('Hilton hotel (Nairobi, Kenya) 02.JPG',note='Commons file; licence/author must be confirmed.')),('Nairobi Hilton hotel aerial top down circular roof',commons('Hilton Nairobi from above.jpg',note='Commons file; licence/author must be confirmed.')),evidence='Hilton’s official hotel page describes 17 floors in the tower block; secondary accounts report 20. Verify total height and podium counting independently.'),
 sheet('icea','ICEA Building','01 · CBD','~59 m in OSM; 19 floors reported by secondary source', ['#A7AAA3','#627F8B','#343F43','#C8BFA8'], 'Concrete frame, blue-grey glazing','Flat/stepped service roof','Rectangular grid; contrast with Lonrho curtain wall','Use a Nairobi-specific source; ICEA Building is not IECA/other similarly named buildings.',('Nairobi ICEA Building front Kenyatta Avenue daytime',ICEA),('Nairobi ICEA Building side facade daylight',commons('IECA Building.jpg',note='Commons filename is misspelled IECA; listed for Nairobi ICEA Building; verify author/licence on file page.')),('Nairobi ICEA Building aerial top down roof Nairobi',None)),
 sheet('lonrho','Lonrho House','01 · CBD','~80 m published; 22 floors; OSM named footprint is suspiciously tiny', ['#527486','#7F9EA8','#D0CCC0','#273D48'], 'Blue reflective glazing, pale concrete/metal frame','Flat crown; rooftop services','Continuous reflective curtain wall with a regular vertical grid','Do not infer a footprint from the single named OSM point-like geometry; preserve existing data and validate footprint before art.',('Nairobi Lonrho House front Standard Street daytime',LONRHO),('Nairobi Lonrho House side glass facade daytime',web('Lonrho House','https://www.gpsmycity.com/attractions/lonrho-house-23302.html','Reference location and visual context; rights unverified.')),('Nairobi Lonrho House aerial top down roof Nairobi',None)),
 sheet('anniversary','Anniversary Towers','01 · CBD','~80 m / 22 storeys reported; OSM 80 m', ['#B1A78D','#728C94','#D5C9A9','#3F5058'], 'Mosaic/stone panels and tinted glass','Flat roof with service crown','Regular vertical piers and horizontal floor bands','Keep separate from AmBank and adjacent towers. Source filename is misspelled “Anniversery”.',('Nairobi Anniversary Towers front University Way daytime',ANNIVERSARY),('Nairobi Anniversary Towers side facade University Way daytime',None),('Nairobi Anniversary Towers aerial top down roof University Way Nairobi',None)),
 sheet('bruce','Bruce House','01 · CBD','~48 m OSM; 15 floors reported', ['#B4A990','#8B8E87','#395B69','#D2CAB7'], 'Concrete/masonry with dark window grid','Flat service roof','Regular rectangular openings; inspect facade rhythm','Use actual Nairobi Bruce House (Standard Street), not a generic office tower.',('Nairobi Bruce House front Standard Street daytime',web('Bruce House','https://www.elimucentre.com/bruce-house-nairobi-location/','Location reference; photo rights unverified.')),('Nairobi Bruce House side facade Standard Street Nairobi daytime',None),('Nairobi Bruce House aerial top down roof Standard Street Nairobi',None)),
 sheet('teleposta','Teleposta Towers','01 · CBD','120 m published; 27 floors; OSM 120 m', ['#A6A99D','#5F7780','#C5C2AF','#344A53'], 'Concrete, dark/blue glazing, pale metal trim','Stepped roof/crown; rooftop plant','Vertical window strips and pale horizontal/vertical frame','Keep on Kenyatta Avenue; do not replace with a generic skyscraper.',('Nairobi Teleposta Towers front Kenyatta Avenue daytime',TELEPOSTA),('Nairobi Teleposta Towers side facade daytime',None),('Nairobi Teleposta Towers aerial top down roof Nairobi',None)),
 sheet('old-station','Old CBD Nairobi Railway Station','01 · CBD','~8–12 m main building (estimate); preserve OSM station footprint', ['#D7C8A6','#9A7757','#604A35','#3E4E44'], 'Weathered painted masonry, timber/metal canopy','Pitched roofs and long platform canopies','Arched/rectangular openings; platform-side rhythm','This is the old CBD station, not Nairobi Terminus at Syokimau. Keep railway corridor and NPC paths clear.',('Nairobi old CBD Railway Station front entrance daytime',OLDSTATION),('Nairobi old CBD Railway Station side platform canopy daytime',None),('Nairobi old CBD Railway Station aerial top down tracks roof',None)),
 sheet('uhuru','Uhuru Park skyline','01 · CBD','Park: mapped OSM area; skyline landmarks keep real heights', ['#5A713E','#83994C','#B8A473','#729BB1'], 'Grass, dirt paths, foliage; skyline glass and concrete','Open skyline and tree canopy','Background towers; KICC/Times/City Hall silhouettes','Use as a composition reference; retain park position and do not place stadiums in CBD.',('Nairobi Uhuru Park skyline KICC front from park daylight',UHURU),('Nairobi Uhuru Park skyline side KICC Times Tower from park daylight',None),('Nairobi Uhuru Park aerial top down park KICC skyline',web('Uhuru Park aerial','https://www.pexels.com/photo/an-aerial-photography-of-uhuru-park-near-the-city-buildings-9833516/','Pexels reference; verify licence and photographer before redistribution.'))),
 sheet('central-park','Central Park skyline','01 · CBD','Park: mapped OSM area; skyline landmarks keep real heights', ['#56723D','#7C8A45','#A78F60','#789CAF'], 'Grass, mature trees, dirt/paved paths','Tree canopy and skyline','Background towers and park edges','Central Park is separate from Uhuru Park; do not collapse them into one location.',('Nairobi Central Park skyline front KICC daylight',None),('Nairobi Central Park skyline side trees KICC daytime',None),('Nairobi Central Park aerial top down park Nairobi CBD',None)),
 sheet('kencom-stage','Kencom Stage','02 · Stages','Stage footprint from OSM; shelter ~2.5–3.5 m if present', ['#526A54','#E2D2A0','#2C3A36','#B8A270'], 'Concrete/paving, painted metal, matatu shelter/sign','Small canopy/shelter if visible; do not invent a large terminal','Route boards, vehicle windows and open pedestrian gaps','Stage is separate from Kencom House. Keep existing traffic and NPC paths clear.',('Nairobi Kencom matatu stage front daytime Moi Avenue',web('Kencom stage','https://jambonairobi.co.ke/services/public-transport/road-transport-nairobi-outskirts/kencom-bus-stage/','Stage reference; photo rights unverified.')),('Nairobi Kencom matatu stage side Moi Avenue matatus daytime',None),('Nairobi Kencom matatu stage aerial top down Moi Avenue',None)),
 sheet('ambassador','Ambassador Stage','02 · Stages','Stage footprint from OSM; shelter ~2.5–3.5 m if present', ['#A98242','#536D53','#D6C9A8','#313F3A'], 'Concrete/paving, painted metal, route signage','Small shelter/canopy only where visible','Route boards and vehicle windows','Use the correct Ambassadeur / Moi Avenue location; do not confuse with Kencom.',('Nairobi Ambassador Ambassadeur matatu stage front Moi Avenue daytime',web('Kencom and Ambassador stages','https://pulse.co.ke/story/kencom-ambassador-railways-moi-avenue-and-mfangano-street-stages-to-be-closed-friday-2024082208202731715','Photo reference; rights unverified.')),('Nairobi Ambassador Ambassadeur matatu stage side Moi Avenue daytime',None),('Nairobi Ambassador Ambassadeur matatu stage aerial top down Moi Avenue',None)),
 sheet('globe','Globe Roundabout stage','02 · Stages','Mapped roundabout/stage footprint; no large terminal assumed', ['#687B4D','#A68B5A','#D2C5A3','#3B4B40'], 'Asphalt, paving, painted metal, route boards','Open stage; flyover is separate existing OSM structure','Vehicle and sign details','Do not change roads, roundabout, flyover or traffic. Separate Globe from Khoja.',('Nairobi Globe Roundabout matatu stage front daytime',web('Globe roundabout','https://nairobinews.nation.co.ke/news/nmss-planned-bus-park-at-globe-seeks-to-unclog-city','Stage and plans reference; photo rights unverified.')),('Nairobi Globe Roundabout matatu stage side flyover daytime',None),('Nairobi Globe Roundabout matatu stage aerial top down Nairobi',None)),
 sheet('khoja','Khoja / Koja Stage','02 · Stages','Mapped stage footprint; shelter ~2.5–3.5 m if present', ['#657447','#B28B52','#D8CCAD','#36453C'], 'Asphalt/paving, painted metal, route boards','Small shelters only where visible','Vehicle windows and route boards','Khoja/Old Nation House is distinct from Globe; preserve named OSM streets.',('Nairobi Khoja Koja Old Nation House matatu stage front daytime',web('Khoja stage','https://nairobinews.nation.africa/khoja-matatu-stage-nairobi/','Stage photo and location; rights unverified.')),('Nairobi Khoja Koja matatu stage side Tom Mboya Street daytime',None),('Nairobi Khoja Koja matatu stage aerial top down Nairobi',None)),
 sheet('talanta','Talanta Sports City / Jamhuri','03 · Stadiums','60,000 seats / 105 × 68 m pitch published; correct Jamhuri/Ngong Road site', ['#DCE2DF','#B4202C','#137A76','#327B3C'], 'White lattice facade, red shields, concrete bowl, hybrid grass','Fully covered roof; white lattice exterior','Teal lower tier, red upper tier; glass executive suites','Separate from Kasarani and Nyayo; do not place in CBD. Match-day vs empty presets; seats/grass remain distinct.',('Talanta Stadium Nairobi Jamhuri exterior front white lattice red shields daytime',web('Talanta stadium','https://talantastadium.live/','Exterior, aerial, plaza and interior references; rights unverified.')),('Talanta Stadium Nairobi Jamhuri exterior side white lattice entrance plaza daytime',None),('Talanta Stadium Nairobi Jamhuri aerial top down roof stadium 60000',None),extras=[('Entrance detail','Talanta Stadium Nairobi Jamhuri entrance gates plaza daytime',None),('Interior pitch / seats','Talanta Stadium Nairobi Jamhuri interior pitch seats teal red daytime',None)],evidence='Talanta site describes 60,000 seats, 105×68 m hybrid pitch and Jamhuri/Ngong Road location; verify official project sources before construction.'),
 sheet('kasarani','Kasarani / Moi International Sports Centre','03 · Stadiums','~60,000 seats reported; 105 × 68 m pitch target (verify); separate Kasarani site', ['#B9C0BC','#7A8B88','#2F6A45','#D2BE54'], 'Concrete bowl, metal roof, grass/track','Partial/covered stand roof; inspect current renovation','Seat bands and aisles; running track if visible','Do not confuse with Talanta or Nyayo; keep match-day and empty presets separate.',('Kasarani Stadium Nairobi exterior front entrance daytime',KASARANIFRONT),('Kasarani Stadium Nairobi exterior side roof stands daytime',None),('Kasarani Stadium Nairobi aerial top down stadium 60000',None),extras=[('Interior pitch / seats','Kasarani Stadium Nairobi interior pitch seats daytime',KASARANI)]),
 sheet('nyayo','Nyayo National Stadium','03 · Stadiums','~18,000–30,000 capacity varies by source; 105 × 68 m pitch target; Mombasa/Langata/Aerodrome', ['#B6BAB0','#607F79','#326E43','#CFBC62'], 'Concrete bowl, metal roof, grass/track','Partial stand canopy; inspect renovated roof','Seat rows and aisles; track if visible','Wikipedia sources disagree on capacity; label estimates and validate. Separate from CBD and Kasarani.',('Nyayo National Stadium Nairobi exterior front entrance daytime',NYAYO),('Nyayo National Stadium Nairobi exterior side roof stands daytime',None),('Nyayo National Stadium Nairobi aerial top down stadium',None),extras=[('Interior pitch / seats','Nyayo National Stadium Nairobi interior pitch seats daytime',None)]),
 sheet('sgr-terminus','Nairobi Terminus / Syokimau','04 · SGR','Terminal: ~12–18 m roof height (estimate); site and platforms from references', ['#C8C8BA','#7E8A83','#B15E3D','#2F535B'], 'Concrete, metal roof, glass concourse','Large pitched/segmented roof; covered platform canopies','Wide glazed concourse, platform openings and repeated bays','Nairobi Terminus is at Syokimau, not old CBD station. Do not change map or routes to force it into CBD.',('Nairobi SGR Terminus Syokimau exterior front daytime',SGREXTERIOR),('Nairobi SGR Terminus Syokimau exterior side roof platform daytime',SGRSTATION),('Nairobi SGR Terminus Syokimau aerial top down roof tracks',None),extras=[('Concourse','Nairobi SGR Terminus Syokimau concourse waiting area interior daytime',commons('Nairobi Terminus waiting area.jpg',note='Commons file; licence/author must be confirmed.')),('Platform','Nairobi SGR Terminus Syokimau platform daytime',PLATFORM)]),
 sheet('sgr-train','Madaraka Express / SGR train','04 · SGR','~20–25 m per coach estimate; standard gauge 1.435 m; locomotive ~20 m estimate', ['#C65B2B','#E6D9B7','#2D6A77','#273436'], 'Painted metal, dark glazing, steel underframe','Locomotive roof and coach roof equipment; inspect exact class','Coach windows repeated in a consistent module; doors and livery','Use DF8B for the locomotive if verified; no real sponsor logos. Keep animation/ride separate from existing traffic.',('Nairobi SGR Madaraka Express train front locomotive DF8B daytime',commons('Kenya Railways DF8B locomotive on the new SGR line, 06-06-2017.jpg','Erasmus Kamugisha','CC BY-SA 4.0',note='DF8B locomotive; 6 June 2017.')),('Nairobi SGR Madaraka Express train side coaches livery daytime',SGRTRAIN),('Nairobi SGR Madaraka Express train top down roof coaches aerial',None),extras=[('Coaches / livery','Nairobi SGR Madaraka Express passenger coaches side livery daytime',web('Madaraka Express','https://tripsasa.com/madaraka-express-sgr-kenya-train/','Train reference; rights unverified.'))]),
 sheet('sgr-viaduct','SGR viaduct through Nairobi National Park','04 · SGR','~6–10 m clear span height estimate; verify spans and pier spacing', ['#A7A79A','#7D8076','#596D42','#B8A36E'], 'Concrete deck and piers; steel rail','Repeated deck spans and piers; open wildlife passage','No windows; rail/edge barriers','Keep the park crossing distinct from Nairobi Expressway and do not alter roads or NPC paths.',('Nairobi National Park SGR viaduct front spans wildlife crossing daytime',SGRVIADUCT),('Nairobi National Park SGR viaduct side concrete piers daytime',None),('Nairobi National Park SGR viaduct aerial top down railway park',web('SGR viaduct','https://english.news.cn/20250522/46e1ef88310a45e591726114406d0d68/c.html','Railway viaduct photo reference; rights unverified.'))),
 sheet('old-train','Old metre-gauge CBD train','04 · SGR','Metre gauge 1.000 m; locomotive/coach scale to verify from references', ['#557455','#D6C59A','#3F4C43','#8B6B44'], 'Painted metal, dark glazing, steel underframe','Locomotive roof and older coach roof details','Older coach windows and doors; not SGR livery','Use old Nairobi Railway Station train/locomotive, not Madaraka Express.',('Nairobi old metre gauge train front locomotive Nairobi Railway Station daytime',commons('Diesel locomotive 9607 at Nairobi railway station, Kenya.jpg',note='Commons file; licence/author must be confirmed.')),('Nairobi old metre gauge train side coaches Nairobi Railway Station daytime',OLDTRAIN),('Nairobi old metre gauge train top down coaches Nairobi Railway Station',None)),
 sheet('park-gate','Nairobi National Park main gate','05 · Nature','~3–5 m gate/structure height (estimate); verify gate variant', ['#8D4435','#B7A486','#526845','#D6C7A4'], 'Stone/concrete gate, painted metal and roof','Red/brown pitched or hipped gate roof; inspect exact gate','Gate lettering and open passage; no real logos','Main gate on Langata Road is distinct from Safari Walk/Animal Orphanage and Mbagathi gate.',('Nairobi National Park main gate front entrance Langata Road daytime',web('Park gates','https://nairobiparkkenya.com/blogs/best-gates-for-nairobi-park-entry','Main gate photo; rights unverified.')),('Nairobi National Park main gate side stone wall roof daytime',None),('Nairobi National Park main gate aerial top down entrance Langata Road',None)),
 sheet('park-savanna','Nairobi National Park savanna / skyline','05 · Nature','Open habitat; skyline distance/scale from photographic references', ['#B49A61','#8D814E','#687B42','#8BAAB2'], 'Dry grass, soil, scattered acacias and distant city','Open sky and flat-topped canopies','Distant towers; do not add random skyscrapers','Use real Nairobi skyline positions, haze and sparse distant animals; not a zoo-like density.',('Nairobi National Park savanna skyline front giraffe daytime',GIRAFFE),('Nairobi National Park savanna skyline side acacia dry grass daytime',SAVANNA),('Nairobi National Park savanna aerial top down grass acacia skyline',None)),
 sheet('park-animals','Nairobi National Park distant animals','05 · Nature','Giraffe ~4.5–5.5 m; zebra ~1.3–1.5 m shoulder; buffalo ~1.4–1.7 m (estimates)', ['#B18B51','#4C3C29','#D8CFB2','#3C3B32'], 'Natural fur/skin; no toy-like geometry','Animal silhouettes; species-specific proportions','Not applicable: silhouette, markings and gait','Use references for each species actually modeled; CC0 first, model missing in Blender; keep distant LODs cheap.',('Nairobi National Park giraffe zebra buffalo front daytime',GIRAFFE),('Nairobi National Park giraffe zebra buffalo side profile daytime',None),('Nairobi National Park animals aerial top down giraffe zebra buffalo',None)),
 sheet('safari-walk','Safari Walk / Animal Orphanage entrance','05 · Nature','~3–5 m gate/structure (estimate); separate from park main gate', ['#7C6747','#A78D61','#5A7545','#D4C3A0'], 'Stone/wood, painted metal, signage','Small roofed entrance structures; inspect actual entrance','Open gate/boardwalk and signage','These are adjacent attractions; do not conflate with Sheldrick or Giraffe Centre.',('Nairobi Safari Walk Animal Orphanage entrance front daytime',web('Safari Walk / orphanage','https://nairobipark.org/nairobi-animal-orphanage/','Entrance reference; rights unverified.')),('Nairobi Safari Walk Animal Orphanage entrance side boardwalk daytime',None),('Nairobi Safari Walk Animal Orphanage aerial top down entrance',None)),
 sheet('karura-gate','Karura Forest entrance / Gate A','05 · Nature','~3–5 m entrance structure (estimate); main Limuru Road gate', ['#586C3D','#A38B61','#C7BA92','#344E3A'], 'Wood/metal gate, signage, paving and forest edge','Small roofed/arched entrance if present','Gate openings and route signage','Use Gate A on Limuru Road as default; do not confuse with other Karura gates.',('Karura Forest Nairobi Gate A Limuru Road entrance front daytime',web('Karura gate','https://www.beyondforest.org/post/karura-forest-map','Gate/map reference; rights unverified.')),('Karura Forest Nairobi Gate A entrance side daytime',None),('Karura Forest Nairobi Gate A aerial top down entrance Limuru Road',None)),
 sheet('karura-road','Karura forest road / tall trees','05 · Nature','Tall canopy ~15–30 m (estimate); trail widths verify from references', ['#304D36','#526D3E','#8A704B','#A58F61'], 'Dirt paths, trunks, foliage, dappled light','Dense canopy with tall vertical trunks','No windows; trail and tree spacing','Use real leaf cards, not solid blobs; no trees/props in road or NPC paths.',('Karura Forest Nairobi forest road tall trees front daytime',KARURATREES),('Karura Forest Nairobi forest road side tall trees path daytime',None),('Karura Forest Nairobi forest road aerial top down canopy trail',None)),
 sheet('karura-waterfall','Karura waterfall','05 · Nature','~15 m waterfall reported by secondary source; verify height', ['#647D69','#3F6557','#8A7B60','#C4D4CA'], 'Rock, vegetation, water','Natural waterfall and rock ledges','No windows; water flow and rock silhouette','Use a real reference; avoid uniform foam or a flat blue plane. Keep paths clear.',('Karura Forest Nairobi waterfall front daylight',KARURA),('Karura Forest Nairobi waterfall side rocks vegetation daylight',None),('Karura Forest Nairobi waterfall aerial top down water rocks',None)),
 sheet('giraffe-centre','Giraffe Centre exterior','05 · Nature','~3–6 m visitor structures (estimate); raised feeding deck', ['#9C784B','#6D7043','#CBB78D','#405A3B'], 'Timber/wood, stone, thatch/roof tiles as visible','Low pitched roofs and raised feeding platform','Open visitor structures, rails and signage','Langata, separate from Giraffe Manor and Sheldrick. No real logos.',('Nairobi Giraffe Centre Langata entrance exterior front daytime',GIRAFFEENTRANCE),('Nairobi Giraffe Centre Langata exterior side feeding platform daytime',GIRAFFECENTRE),('Nairobi Giraffe Centre Langata aerial top down entrance platform',None)),
 sheet('sheldrick','Sheldrick Wildlife Trust exterior','05 · Nature','~3–6 m visitor/compound structures (estimate)', ['#9A7951','#687245','#C3B18A','#3F5739'], 'Timber/stone, fencing, low visitor structures','Low pitched or simple roof structures; inspect exact site','Open compound, gates and fences','Separate from Nairobi Animal Orphanage and Giraffe Centre. Public nursery is near Mbagathi gate.',('Nairobi Sheldrick Wildlife Trust elephant orphanage exterior entrance front daytime',None),('Nairobi Sheldrick Wildlife Trust exterior side compound fence daytime',None),('Nairobi Sheldrick Wildlife Trust aerial top down compound entrance Nairobi',None)),
 sheet('matatu','Colorful matatu','06 · Vehicles','14-seater variant ~4.8–5.4 × 1.7–1.9 × 2.0–2.3 m (estimate); 33-seater separate', ['#E8BE30','#B83235','#2B8B8B','#323D44'], 'Painted metal, glass, vinyl graffiti, fabric seats','Roof rack/light bar only where visible','Front/rear glazing, side sliding door and repeated passenger windows','Use original graffiti and invented plates KDK/KDM. No real artist/brand/sponsor logos. Mesh and sound swap only.',('Nairobi matatu graffiti front 14 seater daytime',None),('Nairobi matatu graffiti side 14 seater daytime',MATATU),('Nairobi matatu 14 seater top down roof aerial',None),extras=[('Rear','Nairobi matatu graffiti rear 14 seater daytime',None),('Interior','Nairobi matatu interior seats 14 seater graffiti ceiling daytime',web('Matatu interior','https://www.mol-africa.net/media-items/blog/2025-01-08-matatus-in-nairobi.html','Interior and graffiti reference; rights unverified.'))]),
 sheet('boda','Boda boda rider / reflector / helmet','06 · Vehicles','Motorcycle ~2.0 × 0.8 × 1.2 m; rider ~1.65–1.85 m (estimates)', ['#D2D52C','#262B2B','#A6A8A0','#C34831'], 'Metal, rubber, reflective fabric, plastic helmet','Helmet shell and visor; bike seat/handlebars','No windows; reflector vest stripes and helmet details','Use generic rider and invented plates. No real sponsor logos. Mesh-only swap, do not change physics.',('Nairobi boda boda rider front helmet reflector vest daytime',BODA),('Nairobi boda boda rider side helmet reflector vest motorcycle daytime',None),('Nairobi boda boda motorcycle top down rider helmet reflector vest',None)),
 sheet('probox','Toyota Probox','06 · Vehicles','~4.1–4.3 × 1.7 × 1.5 m (estimate); verify variant', ['#E4E2D6','#A7AA9F','#354A55','#292F30'], 'Painted metal, glass, rubber, fabric interior','Simple roof and roof rails only if present','Square side windows, boxy wagon proportions','Use generic vehicle silhouette; do not reproduce Toyota logos or real plates.',('Nairobi Toyota Probox taxi front daytime Kenya',web('Probox','https://www.autoskenya.com/','Vehicle reference source; rights unverified.')),('Nairobi Toyota Probox taxi side daytime Kenya',None),('Nairobi Toyota Probox taxi top down roof aerial',None)),
 sheet('nissan-note','Nissan Note / Uber','06 · Vehicles','~4.0–4.1 × 1.7 × 1.5 m (estimate); verify generation', ['#D8DAD1','#7B8B93','#344A50','#2E3435'], 'Painted metal, glass, rubber','Compact hatchback roofline','Large windshield and swept side glazing','Use generic ride-hail styling; no Uber/Nissan logos or real plates.',('Nairobi Nissan Note Uber taxi front daytime Kenya',web('Nissan Note','https://automag.co.ke/2026/08/26/nissan-note-e-power-review-kenyas-favourite-uber-car-explained/','Vehicle reference; rights unverified.')),('Nairobi Nissan Note Uber taxi side daytime Kenya',None),('Nairobi Nissan Note Uber taxi top down roof aerial',None)),
 sheet('police','Police Land Cruiser pickup with cage','06 · Vehicles','~5.0–5.3 × 1.8–1.9 × 1.9 m (estimate); verify variant', ['#D5D8CD','#34444A','#727B76','#2E3434'], 'Painted metal, glass, rubber, steel cage','Pickup cab and rear cage/roof','Cab glazing and open cage bars','No real police insignia or plates; use generic public-service styling and invented KDK/KDM plates.',('Kenya Nairobi police Land Cruiser pickup cage front daytime',web('Police pickup','https://citizen.digital/news/cop-turned-thief-stolen-police-land-cruiser-recovered-in-mwingi-306537','Vehicle reference; rights unverified.')),('Kenya Nairobi police Land Cruiser pickup cage side daytime',None),('Kenya Nairobi police Land Cruiser pickup cage top down aerial',None)),
 sheet('askari','County askari pickup','06 · Vehicles','~4.8–5.2 × 1.8 × 1.8 m (estimate)', ['#D9D9BF','#63775B','#B69A4F','#303C37'], 'Painted metal, glass, rubber, steel bed','Pickup cab and bed; inspect if cage is present','Cab glazing and bed/side rails','Use generic county styling, not real logos or plates. Mesh-only swap.',('Nairobi county askari pickup truck front daytime',None),('Nairobi county askari pickup truck side daytime',None),('Nairobi county askari pickup truck top down aerial',None)),
 sheet('lorry','Nairobi lorry / cargo truck','06 · Vehicles','~7–10 × 2.4 × 3.0–3.8 m (estimate); choose a common variant', ['#7B8C8B','#C7A66B','#4A5553','#333D3E'], 'Painted metal, rubber, glass, cargo bed','Cab and cargo box/flatbed; inspect variant','Large cab windshield and side windows','No real cargo logos; use original/invented markings. Preserve traffic and physics.',('Nairobi Kenya lorry cargo truck front daytime',None),('Nairobi Kenya lorry cargo truck side daytime',None),('Nairobi Kenya lorry cargo truck top down aerial',None)),
 sheet('mkokoteni','Mkokoteni handcart','06 · Vehicles','~1.5–2.0 × 0.8–1.0 m; ~0.8–1.2 m height (estimate)', ['#4E6257','#A37A48','#858B80','#383F38'], 'Wood/metal frame, rubber wheels','Open cart bed and handles','No windows; wheel/axle and cargo detail','Use a Nairobi-specific photo when available; no real branding.',('Nairobi mkokoteni handcart front daytime',MKOKO),('Nairobi mkokoteni handcart side wheels handles daytime',None),('Nairobi mkokoteni handcart top down cargo bed',None)),
 sheet('jacaranda','Jacaranda','07 · Streets / trees','~10–20 m height; ~10–15 m spread (estimate)', ['#7C6FA2','#9E8ABB','#526C3C','#827563'], 'Bark, fine pinnate leaf cards, purple flowers','Broad spreading crown; seasonal bloom','Not applicable: foliage silhouette and leaf texture','Use real leaf cards, sparse crown and seasonal purple; preserve mapped tree coordinates.',('Nairobi jacaranda tree front purple flowers daytime',None),('Nairobi jacaranda tree side canopy trunk daytime',None),('Nairobi jacaranda tree aerial top down purple canopy',None)),
 sheet('acacia','Acacia','07 · Streets / trees','~5–15 m height; broad flat crown (estimate)', ['#566B3B','#6D7B42','#8C7651','#A49161'], 'Bark, fine leaf cards, forked trunk','Flat umbrella crown, not a sphere','Not applicable: forked silhouette and leaf texture','Nairobi National Park reference preferred; Amboseli photo is explicitly comparative only.',('Nairobi National Park acacia tree front flat crown daytime',ACACIA),('Nairobi National Park acacia tree side forked trunk umbrella daytime',None),('Nairobi National Park acacia tree aerial top down crown',None)),
 sheet('palm','Street palm','07 · Streets / trees','~8–18 m height (estimate); trunk and crown proportions vary', ['#526F3C','#6B8448','#88785A','#A18F63'], 'Textured trunk, long fronds','Crown of arching fronds','Not applicable: frond silhouette','Use Nairobi street palms; do not use generic tropical palm proportions indiscriminately.',('Nairobi street palm tree front trunk fronds daytime',None),('Nairobi street palm tree side fronds trunk daytime',None),('Nairobi street palm tree aerial top down crown',None)),
 sheet('pine','Pine / conifer','07 · Streets / trees','~12–25 m height (estimate); use Nairobi context', ['#345641','#4F6D4A','#795F42','#7E805C'], 'Bark and needle/branch cards','Layered conical/irregular crown','Not applicable: branch tiers','Use Nairobi/Karura context; preserve mapped tree positions and avoid road blockage.',('Nairobi pine conifer tree front trunk canopy daytime',None),('Nairobi pine conifer tree side branch tiers daytime',None),('Nairobi pine conifer tree aerial top down crown',None)),
 sheet('cabro','Cabro / pavement','07 · Streets / trees','Blocks ~0.10–0.25 m module; pavement width from OSM/road data', ['#A49B87','#B9AE94','#815C4C','#555B53'], 'Concrete pavers, dust, joints and worn edges','Ground surface; not a roof','Interlocking pattern and curb transitions','Use texture-scale reference, not a generic asphalt shader. Preserve road footprints and pedestrian clearances.',('Nairobi Kenya cabro paving blocks grey red pavement front daytime',web('Cabro pavers','https://www.premiumcabro.com/products/cabro','Material reference; rights unverified.')),('Nairobi Kenya cabro pavement side curb interlocking blocks daytime',None),('Nairobi Kenya cabro pavement top down interlocking pattern',None)),
 sheet('shelter','Matatu shelter / stage sign','07 · Streets / trees','~2.5–3.5 m height; footprint from stage reference', ['#68775A','#B39A65','#D5C6A1','#36473D'], 'Painted metal, concrete base, route board','Small canopy/roof if present','Route sign and open waiting area','Use original route names/marks only where permitted; no real sponsor logos. Do not block NPC paths.',('Nairobi matatu shelter stage sign front daytime',None),('Nairobi matatu shelter stage sign side roof daytime',None),('Nairobi matatu shelter stage sign top down roof',None)),
 sheet('mama-mboga','Mama mboga umbrella / produce stall','07 · Streets / trees','Umbrella ~1.8–2.4 m diameter; stall ~1–2 m wide (estimate)', ['#C49437','#6F8B4B','#B6583F','#D7C49A'], 'Fabric umbrella, crates, produce, wood/metal stand','Umbrella canopy and pole','No windows; produce arrangement and stall edges','Use generic produce and no real logos. Keep clear of road/NPC paths.',('Nairobi mama mboga umbrella produce stall front daytime',MAMA),('Nairobi mama mboga umbrella produce stall side daytime',None),('Nairobi mama mboga umbrella produce stall top down canopy',None)),
 sheet('newspaper','Newspaper stand','07 · Streets / trees','~1.5–2.0 m height; ~1–2 m wide (estimate)', ['#BBA878','#506A64','#D3C7A1','#3D4742'], 'Wood/metal rack, printed papers, worn paint','Small canopy only if present','Newspaper panels and rack grid','Use invented headlines and mastheads; no real newspaper logos.',('Nairobi newspaper stand street vendor front daytime',web('Newspaper vendor','https://nairobinews.nation.africa/tag/newspaper-vendors','Street-vendor reference; rights unverified.')),('Nairobi newspaper stand street vendor side rack daytime',None),('Nairobi newspaper stand top down rack newspapers',None)),
 sheet('poles','Street poles / overhead wires','07 · Streets / trees','Poles ~8–12 m; wire spacing from street reference', ['#7A7B6C','#A9A68E','#303B37','#6B5540'], 'Concrete/wood poles, metal brackets, cables','Pole tops and crossarms','No windows; cable sag and attachment detail','Use restrained, location-appropriate cables; do not obstruct roads or NPC paths.',('Nairobi CBD street electricity poles overhead wires front daytime',None),('Nairobi CBD street electricity poles overhead wires side daytime',None),('Nairobi CBD street electricity poles overhead wires aerial top down',None)),
 sheet('generic-facades','Generic OSM facades / ground shops','08 · Generic city','Heights from OSM; estimates only where missing; preserve footprints', ['#C8B89A','#A99A7E','#557078','#6F5D43'], 'Weathered concrete, stone, painted masonry, glass','Flat/parapet roofs, occasional mabati','Regular but varied window grids, shutters and ground shops','Use OSM footprints and heights; avoid random American skyscrapers. No real logos; parody signs only.',('Nairobi CBD generic building facade ground shop front daytime',None),('Nairobi CBD generic building facade side windows shutters daytime',None),('Nairobi CBD generic building facade aerial top down rooftop',None)),
 sheet('rooftops','Rooftop tanks / antennas / AC','08 · Generic city','Tanks ~1–3 m; antennas ~1–6 m; AC ~0.5–1 m (estimates)', ['#7D8A86','#A8A591','#4A5B56','#C2B79A'], 'Plastic/metal tanks, steel frames, AC housings','Flat roof plant and service equipment','No windows; repeated rooftop equipment silhouettes','Place only within existing rooftops; avoid floating props and do not block access routes.',('Nairobi CBD rooftop water tank antenna AC front daytime',None),('Nairobi CBD rooftop water tank antenna AC side daytime',None),('Nairobi CBD rooftop water tank antenna AC aerial top down',None)),
 sheet('shop-signs','Weathered shop signs / parody signage','08 · Generic city','Signs ~0.5–1.5 m high; storefront widths from OSM footprint', ['#B8A073','#4C6658','#A84E3A','#D8C89F'], 'Painted metal/wood, faded vinyl, weathered concrete','Signboards and awnings; inspect real examples','Ground-floor shutters and signage rhythm','Use only invented/parody signs: SALIO BANK, SACCO, M-PESA AGENT, HOTELI, CYBER, CHEMIST, SALON, DUKA. No real logos.',('Nairobi CBD weathered shop signs SALIO BANK SACCO HOTELI CYBER CHEMIST SALON DUKA daytime',None),('Nairobi CBD weathered shop signs side awning shutters daytime',None),('Nairobi CBD weathered shop signs aerial top down storefront',None)),
]

CSS = '''
:root{--ink:#142c2b;--muted:#526965;--paper:#f5f1e6;--line:#d8d1bd;--accent:#b65033;--green:#305b46}*{box-sizing:border-box}body{margin:0;background:#e9e4d6;color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Arial,sans-serif}a{color:#174f70}main{max-width:1160px;margin:0 auto;padding:28px}.hero{background:var(--ink);color:#fff;border-radius:15px;padding:34px 38px;margin:0 0 22px}.hero h1{font-size:38px;line-height:1.05;margin:0 0 10px}.hero p{margin:5px 0;color:#d9e4d9}.hero a{color:#ffe6a3}.notice{background:#fff8df;border-left:5px solid #b65033;padding:14px 18px;margin:18px 0}.links a{margin-right:18px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:15px}.card h3{margin:0 0 8px}.card small{color:var(--muted)}.sheet{background:#fff;border:1px solid var(--line);border-radius:12px;padding:26px;margin:0 0 22px;break-after:page}.sheet header{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid var(--ink);padding-bottom:14px;margin-bottom:18px}.sheet header h1{margin:0;font-size:30px}.sheet header p{margin:2px 0;color:var(--muted)}.badge{display:inline-block;border-radius:20px;padding:5px 12px;background:#e9eee4;color:var(--green);font-size:12px;font-weight:700;white-space:nowrap}.views{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.view{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#faf8f1}.view h3{margin:0;padding:8px 11px;background:#edf1e8;font-size:13px;text-transform:uppercase;letter-spacing:.06em}.view .photo{height:175px;display:flex;align-items:center;justify-content:center;background:#e9e4d6;overflow:hidden}.view img{width:100%;height:100%;object-fit:contain}.placeholder{padding:15px;text-align:center;color:#586a63;font-size:13px}.placeholder strong{display:block;color:#9a462e;font-size:15px}.view .caption{padding:10px;font-size:12px;line-height:1.3;min-height:100px}.view .caption a{display:inline-block;margin-top:4px}.details{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:17px}.details div{border:1px solid var(--line);border-radius:8px;padding:11px 13px;font-size:13px}.details b{display:block;color:var(--green);font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:4px}.palette{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.swatch{display:flex;align-items:center;gap:4px;font:11px ui-monospace,monospace}.swatch i{width:15px;height:15px;border-radius:4px;border:1px solid #7775}.notes{margin-top:15px;background:#f5f2e8;padding:12px 14px;border-radius:8px;font-size:13px}.evidence{margin-top:8px;color:var(--muted);font-size:12px}.extras{margin-top:13px;font-size:13px}.extras a{margin-right:12px}.extra-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:5px}.extra{display:flex;gap:8px;background:#f5f2e8;border-radius:6px;padding:7px;font-size:11px}.extra img{width:82px;height:58px;object-fit:cover;border-radius:4px}.extra div{min-width:0}footer{color:var(--muted);font-size:12px;margin-top:16px}table{border-collapse:collapse;width:100%;background:#fff}th,td{padding:9px 10px;border:1px solid var(--line);text-align:left;font-size:13px}th{background:#e9eee4}@media(max-width:800px){.views{grid-template-columns:1fr}.view .photo{height:230px}.grid{grid-template-columns:1fr}.sheet header{display:block}.hero h1{font-size:29px}}@page{size:A4 landscape;margin:10mm}@media print{body{background:#fff}main{max-width:none;padding:0}.hero,.index,.notice,.links{display:none}.sheet{margin:0;border:0;border-radius:0;padding:0;page-break-after:always}.sheet:last-child{page-break-after:auto}.views{grid-template-columns:repeat(3,1fr)}.view .photo{height:130px}.view .caption{min-height:75px}.details{margin-top:10px}.sheet header h1{font-size:23px}}
'''


def esc(value):
    return html.escape(str(value), quote=True)


def local_name(source):
    if not source.get('local'):
        return ''
    return source['local'].split('/')[-1]


def source_caption(r):
    bits = []
    if r.get('author'):
        bits.append(r['author'])
    bits.append(r.get('license','Not verified'))
    if r.get('note'):
        bits.append(r['note'])
    return ' • '.join(bits)


def render_ref(r, prefix='images/'):
    img = ''
    if r.get('local'):
        img = f'<img src="{prefix}{esc(local_name(r))}" alt="{esc(r["label"])}">'
    else:
        img = '<div class="placeholder"><strong>Photo not embedded</strong>Use the cited source or exact Google image search below.</div>'
    links = f'<a href="{esc(r["url"])}">Source / file page</a>'
    if r.get('original'):
        links += f' &nbsp; <a href="{esc(r["original"])}">Original / save</a>'
    if r.get('license_url'):
        links += f' &nbsp; <a href="{esc(r["license_url"])}">Licence</a>'
    links += f' &nbsp; <a href="{esc(r["google"])}">Exact Google Images</a>'
    return f'<div class="view"><h3>{esc(r["view"])}</h3><div class="photo">{img}</div><div class="caption"><b>{esc(r["label"])}</b><br>{esc(source_caption(r))}<br>{links}</div></div>'


def render_extra(r,prefix):
    img = f'<img src="{prefix}{esc(local_name(r))}" alt="{esc(r["label"])}">' if r.get('local') else ''
    links = f'<a href="{esc(r["url"])}">Source</a> <a href="{esc(r["google"])}">Google Images</a>'
    if r.get('original'): links += f' <a href="{esc(r["original"])}">Original / save</a>'
    if r.get('license_url'): links += f' <a href="{esc(r["license_url"])}">Licence</a>'
    return f'<div class="extra">{img}<div><b>{esc(r["view"])}</b><br>{esc(r["label"])}<br>{esc(source_caption(r))}<br>{links}</div></div>'


def render_sheet(item, prefix='images/'):
    refs = ''.join(render_ref(r,prefix) for r in item['refs'][:3])
    swatches = ''.join(f'<span class="swatch"><i style="background:{c}"></i>{c}</span>' for c in item['colors'])
    extras = ''.join(render_extra(r,prefix) for r in item['refs'][3:])
    return f'''<article class="sheet" id="{item['slug']}"><header><div><p>{esc(item['group'])} / NAIROBI ENVIRONMENT</p><h1>{esc(item['title'])}</h1><p>{esc(item['size'])}</p></div><span class="badge">REFERENCE ONLY · 1 UNIT = 1 M</span></header><div class="views">{refs}</div><div class="details"><div><b>Palette / hex</b><div class="palette">{swatches}</div></div><div><b>Facade / material</b>{esc(item['material'])}</div><div><b>Roof / silhouette detail</b>{esc(item['roof'])}</div><div><b>Window / surface pattern</b>{esc(item['windows'])}</div></div>{('<div class="extras"><b>Additional requested views:</b><div class="extra-grid">'+extras+'</div></div>') if extras else ''}<div class="notes"><b>Modeling guardrail:</b> {esc(item['notes'])}</div>{('<div class="evidence"><b>Evidence:</b> '+esc(item['evidence'])+'</div>') if item.get('evidence') else ''}<footer>Hex values are provisional art-direction estimates, not sampled from an unlicensed image. Heights marked estimate must be verified before landmark modeling. Photograph licences are listed individually; search targets are not photo citations.</footer></article>'''


def html_doc(title, body):
    return f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(title)}</title><style>{CSS}</style></head><body><main>{body}</main></body></html>'


def md_link(label, url):
    return f'[{label}]({url})'


def make_pdf():
    try:
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4, landscape
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.pdfbase import pdfmetrics
        from reportlab.pdfbase.ttfonts import TTFont
        from reportlab.pdfgen import canvas
        from reportlab.platypus import Paragraph
        from PIL import Image
    except ImportError:
        print('PDF skipped: install reportlab and Pillow to build it.')
        return
    font_dir = Path('/usr/share/fonts/truetype/dejavu')
    if (font_dir/'DejaVuSans.ttf').exists():
        pdfmetrics.registerFont(TTFont('D','%s/DejaVuSans.ttf'%font_dir))
        pdfmetrics.registerFont(TTFont('DB','%s/DejaVuSans-Bold.ttf'%font_dir))
        normal,bold='D','DB'
    else:
        normal,bold='Helvetica','Helvetica-Bold'
    width,height=landscape(A4)
    c=canvas.Canvas(str(OUT/'reference-sheets.pdf'),pagesize=(width,height),pageCompression=1)
    c.setTitle('Nairobi environment reference sheets')
    c.setAuthor('NairobLife environment reference pack')
    def text(x,y,s,size=10,color=colors.HexColor('#142c2b'),face=normal):
        c.setFillColor(color); c.setFont(face,size); c.drawString(x,y,s)
    def para(x,y,w,s,size=9,color='#142c2b',leading=None):
        style=ParagraphStyle('p',fontName=normal,fontSize=size,leading=leading or size+3,textColor=colors.HexColor(color),spaceAfter=0)
        p=Paragraph(s,style); _,h=p.wrap(w,1000); p.drawOn(c,x,y-h); return h
    for i,item in enumerate(DATA,1):
        c.setFillColor(colors.HexColor('#f5f1e6')); c.rect(0,0,width,height,fill=1,stroke=0)
        text(32,height-34,item['group']+' / NAIROBI ENVIRONMENT',10,colors.HexColor('#526965'),bold)
        text(32,height-61,item['title'],23,face=bold)
        text(32,height-82,item['size'],10)
        text(width-172,height-34,'REFERENCE ONLY',9,colors.HexColor('#b65033'),bold)
        c.setStrokeColor(colors.HexColor('#142c2b')); c.setLineWidth(1); c.line(32,height-94,width-32,height-94)
        gap=12; cardw=(width-64-gap*2)/3; y=height-112; ph=140
        for n,r in enumerate(item['refs'][:3]):
            x=32+n*(cardw+gap)
            c.setFillColor(colors.white); c.roundRect(x,y-ph-95,cardw,ph+95,6,fill=1,stroke=0)
            c.setFillColor(colors.HexColor('#e9eee4')); c.rect(x,y-20,cardw,20,fill=1,stroke=0)
            text(x+8,y-14,r['view'].upper(),8,colors.HexColor('#305b46'),bold)
            if r.get('local'):
                ip=IMAGES/local_name(r)
                if ip.exists():
                    try:
                        im=Image.open(ip); iw,ih=im.size; scale=min((cardw-12)/iw,(ph-8)/ih); dw,dh=iw*scale,ih*scale
                        c.drawImage(str(ip),x+(cardw-dw)/2,y-20-(ph-dh)/2-dh,width=dw,height=dh,mask='auto')
                    except Exception:
                        pass
            else:
                text(x+12,y-70,'PHOTO NOT EMBEDDED',9,colors.HexColor('#b65033'),bold)
                para(x+12,y-83,cardw-24,'Use cited source or exact Google image search.',8,'#526965')
            caption=esc(r['label'])+'<br/>'+esc(source_caption(r))
            para(x+8,y-20-ph-5,cardw-16,caption,7.1,'#142c2b',9)
            c.setFillColor(colors.HexColor('#174f70')); c.setFont(normal,6); c.drawString(x+8,y-20-ph-78,'SOURCE / FILE')
            c.linkURL(r['url'],(x+8,y-20-ph-86,x+70,y-20-ph-72),relative=0,thickness=0)
            c.drawString(x+78,y-20-ph-78,'GOOGLE IMAGES')
            c.linkURL(r['google'],(x+78,y-20-ph-86,x+136,y-20-ph-72),relative=0,thickness=0)
            if r.get('original'):
                c.drawString(x+145,y-20-ph-78,'ORIGINAL')
                c.linkURL(r['original'],(x+145,y-20-ph-86,x+187,y-20-ph-72),relative=0,thickness=0)
            if r.get('license_url'):
                c.drawString(x+196,y-20-ph-78,'LICENCE')
                c.linkURL(r['license_url'],(x+196,y-20-ph-86,x+235,y-20-ph-72),relative=0,thickness=0)
        y2=height-370
        for n,(label,value) in enumerate([('PALETTE / HEX','  '.join(item['colors'])),('FACADE / MATERIAL',item['material']),('ROOF / SILHOUETTE',item['roof']),('WINDOW / SURFACE PATTERN',item['windows'])]):
            x=32+(n%2)*(width/2); yy=y2-(n//2)*53
            text(x,yy,label,8,colors.HexColor('#305b46'),bold)
            para(x,yy-8,width/2-45,esc(value),8.5,'#142c2b',11)
        extras=item['refs'][3:]
        if extras:
            for n,r in enumerate(extras):
                ex=32+n*(width/2); ey=115
                c.setFillColor(colors.HexColor('#e9eee4')); c.roundRect(ex,ey-43,width/2-18,43,4,fill=1,stroke=0)
                tx=ex+6
                if r.get('local') and (IMAGES/local_name(r)).exists():
                    ip=IMAGES/local_name(r)
                    try:
                        im=Image.open(ip); iw,ih=im.size; scale=min(48/iw,33/ih); dw,dh=iw*scale,ih*scale
                        c.drawImage(str(ip),ex+5,ey-37,width=dw,height=dh,mask='auto'); tx=ex+60
                    except Exception: pass
                text(tx,ey-10,r['view'].upper(),7,colors.HexColor('#305b46'),bold)
                para(tx,ey-14,width/2-(tx-ex)-24,esc(r['label']),6.3,'#142c2b',8)
                c.setFillColor(colors.HexColor('#174f70')); c.setFont(normal,6.2); c.drawString(tx,ey-34,'SOURCE / GOOGLE IMAGES')
                c.linkURL(r['url'],(tx,ey-39,tx+43,ey-28),relative=0,thickness=0)
                c.linkURL(r['google'],(tx+48,ey-39,tx+110,ey-28),relative=0,thickness=0)
                if r.get('original'):
                    c.drawString(tx+119,ey-34,'ORIGINAL')
                    c.linkURL(r['original'],(tx+119,ey-39,tx+158,ey-28),relative=0,thickness=0)
                if r.get('license_url'):
                    c.drawString(tx+168,ey-34,'LICENCE')
                    c.linkURL(r['license_url'],(tx+168,ey-39,tx+205,ey-28),relative=0,thickness=0)
        guard=63 if extras else 86
        text(32,guard,'MODELING GUARDRAIL',8,colors.HexColor('#305b46'),bold)
        para(32,guard-8,width-64,esc(item['notes']),8.5,'#142c2b',11)
        if item.get('evidence'):
            para(32,35 if extras else 49,width-64,esc(item['evidence']),7.3,'#526965',9)
        text(32,15,f'{i:02d} / {len(DATA):02d}  •  Hex values are provisional; heights marked estimate must be verified. Search targets are not photo citations.',7,colors.HexColor('#526965'))
        c.showPage()
    c.save()


def main():
    OUT.mkdir(parents=True,exist_ok=True); IMAGES.mkdir(exist_ok=True); SHEETS.mkdir(exist_ok=True)
    for item in DATA:
        for r in item['refs']:
            if r.get('local'):
                source=ROOT/r['local']; target=IMAGES/local_name(r)
                if source.exists():
                    if source != target: shutil.copy2(source,target)
                elif not target.exists(): print('Missing thumbnail:',source); r['local']=''
        (SHEETS/f'{item["slug"]}.html').write_text(html_doc(item['title'],render_sheet(item,'../images/')),encoding='utf-8')
    index_cards=''.join(f'<div class="card"><h3><a href="sheets/{item["slug"]}.html">{esc(item["title"])}</a></h3><small>{esc(item["group"])} · {len(item["refs"])} requested targets</small></div>' for item in DATA)
    intro=f'''<section class="hero"><h1>Nairobi environment reference pack</h1><p>{len(DATA)} one-page sheets · {sum(len(i["refs"]) for i in DATA)} exact view targets · 3 front/side/aerial targets per item plus requested extras</p><p>Photographic references are cited individually. No landmark was modeled from memory.</p><p><b>Modelling pass:</b> six CBD landmarks are now built as code geometry from these sheets — Kencom, Hilton, Teleposta, ICEA, Anniversary Towers and a rewritten Archives. See <a href="../MODELLING.md">MODELLING.md</a> for what each sheet changed and what stays unmodelled.</p><p class="links"><a href="reference-sheets.pdf">Download PDF</a><a href="reference-sheets.html">All sheets in one HTML file</a><a href="download-list.md">Exact download list</a><a href="download-list.csv">Download CSV</a><a href="checklist.md">Checklist</a><a href="sources.md">Sources & licences</a><a href="../screenshots/index.html">Before &amp; after screenshots</a><a href="../MODELLING.md">Modelling notes</a></p></section><div class="notice"><b>Important:</b> The pack contains {sum(bool(r.get('local')) for item in DATA for r in item['refs'])} locally embedded licensed thumbnails, plus explicit search targets for remaining views. Search targets are not verified photographs. Commercial/stock references are linked only and not redistributed. No reference photo was used as a texture and no real logos or plates were reproduced. Sheets still marked search need verification before their items are modelled.</div><section class="index"><h2>All sheets</h2><div class="grid">{index_cards}</div></section>'''
    (OUT/'index.html').write_text(html_doc('Nairobi environment reference pack',intro),encoding='utf-8')
    (OUT/'reference-sheets.html').write_text(html_doc('Nairobi reference sheets',intro+''.join(render_sheet(item) for item in DATA)),encoding='utf-8')
    (OUT/'reference-data.json').write_text(json.dumps(DATA,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    with (OUT/'download-list.csv').open('w',newline='',encoding='utf-8') as f:
        w=csv.writer(f); w.writerow(['item','view','query','source','original','google_images','author','licence','licence_url','embedded','note'])
        for item in DATA:
            for r in item['refs']:
                w.writerow([item['title'],r['view'],r['query'],r['url'],r.get('original',''),r['google'],r.get('author',''),r.get('license',''),r.get('license_url',''),bool(r.get('local')),r.get('note','')])
    download=['# Exact photo download / Google Images list','',f'{len(DATA)} items; three required targets per item, with extra views where requested. Click **Source / file page** first, then **Original / save** when available. Use **Exact Google Images** when the slot is a search target or to find a better angle. Do not save stock watermarks as assets.','']
    checklist=['# Nairobi environment reference checklist','',f'- [x] {len(DATA)} one-page sheets created (HTML + PDF).','- [x] Every sheet includes estimated size, hex palette, facade material, roof/silhouette and window/surface pattern.','- [x] Three exact front/side/aerial targets per item; extra stadium, SGR and matatu views where requested.','- [x] Source/licence status shown per image; commercial links are not redistributed.','- [ ] Verify/select the remaining search targets and true top-down/side photos before landmark modeling.','- [x] Four before screenshots and problem notes captured.','- [x] No landmark models or game assets created in this reference stage.',
    '- [x] CBD modelling pass built from these sheets: `kencom`, `hilton`, `teleposta`, `icea`, `anniversaryTowers` (new) and a rewritten `archives`, as code geometry in `src/world/geometry/landmarks.ts`. See [../MODELLING.md](../MODELLING.md).',
    '- [x] Before/after captures of the four standing angles, with the pixel difference measured per view: [../screenshots/index.html](../screenshots/index.html).',
    '- [ ] Trees, park ground, stages, matatus and props still unmodelled: Uhuru Park and Central Park views changed only through the weather fix.',
    '- [ ] Sheets whose items are not modelled yet: City Hall, Parliament Buildings, Supreme Court, Tom Mboya, Dedan Kimathi, Bruce House, Old Railway Station, Lonrho House (deliberately skipped, its OSM way is a 2 m sliver).','', 'Legend: `photo` = locally embedded licensed thumbnail; `source` = linked file/page, not embedded; `search` = exact target, not a verified photograph.','', '| Item | Front | Side | Aerial/top-down |', '|---|---|---|---|']
    sources=['# Sources, attribution and licence register','', 'Only locally embedded thumbnails with a known licence are copied into `images/`. Commercial/stock pages are linked, not redistributed. Search targets are explicitly not verified photographs. All local thumbnail images are reference-only and are not shipped as game textures.','', 'Local previews over 1200 px have been resized to a maximum 1200 px and re-encoded as JPEG, without cropping or colour grading; no image has been upscaled. The earlier repository copies were already resized/recompressed. Original files are linked per item.','', '| Image / reference | Author | Licence | Source | Local |', '|---|---|---|---|---|']
    for item in DATA:
        download += [f'## {item["title"]}', '']
        for r in item['refs']:
            labels=[md_link('Source / file page',r['url']),md_link('Exact Google Images',r['google'])]
            if r.get('original'): labels.insert(1,md_link('Original / save',r['original']))
            if r.get('license_url'): labels.append(md_link('Licence',r['license_url']))
            download.append(f'- **{r["view"]}** — `{r["query"]}` — '+ ' · '.join(labels) + f' — {r.get("license","Not verified")}.')
        download.append('')
        def mark(r): return 'photo' if r.get('local') else ('source' if r.get('kind')=='Commons' or r.get('kind')=='External' else 'search')
        checklist.append(f'| {md_link(item["title"],"sheets/"+item["slug"]+".html")} | {mark(item["refs"][0])} | {mark(item["refs"][1])} | {mark(item["refs"][2])} |')
        for r in item['refs']:
            if r.get('kind')=='Search': continue
            sources.append(f'| {esc(r["label"])} | {esc(r.get("author","") or "See file page")} | {esc(r.get("license", "Verify"))} | {md_link("source",r["url"])} | {local_name(r) if r.get("local") else "linked only"} |')
    (OUT/'download-list.md').write_text('\n'.join(download),encoding='utf-8')
    (OUT/'checklist.md').write_text('\n'.join(checklist)+'\n',encoding='utf-8')
    sources += ['', 'Additional attribution cross-check: [Maploco’s Giraffe Centre photo captions](https://www.maploco.com/top-attractions/nairobi/giraffe-centre/) link to the Commons entrance-sign file and credit Ravi Dwivedi, CC BY-SA 4.0. The linked Commons original is preferred; the third-party thumbnail is not redistributed.', '', 'Additional architectural cross-check: [Hilton Nairobi’s official hotel page](https://www3.hilton.com/en/hotels/kenya/hilton-nairobi-NBOHITW/index.html) describes 17 floors in the tower block; secondary floor counts differ. It is linked for context only, not redistributed.']
    (OUT/'sources.md').write_text('\n'.join(sources)+'\n',encoding='utf-8')
    readme=f'''# Nairobi environment reference pack

Start with [the visual index](index.html), [the printable reference sheets](reference-sheets.pdf), or [all sheets in one HTML file](reference-sheets.html). Every item has its own [one-page HTML sheet](sheets/) and three exact front/side/aerial targets. The pack was published before any landmark modelling, and is now the source the CBD models were read from.

Current pack: {len(DATA)} sheets, {sum(len(i["refs"]) for i in DATA)} exact view targets, and {sum(bool(r.get("local")) for i in DATA for r in i["refs"])} embedded photo slots. The remaining slots are explicitly labelled as linked sources or search targets, not verified photographs.

- [Checklist](checklist.md) — completion and remaining photo gaps.
- [Exact photo download list](download-list.md) — clickable source/original and exact Google Images links.
- [Download CSV](download-list.csv) — spreadsheet-friendly version.
- [Sources and licences](sources.md) — individual citations, rights and local-thumbnail status.
- [Machine-readable reference data](reference-data.json).
- [Baseline screenshots and problems](../screenshots/before/index.html) ([capture notes](../screenshots/before/README.md)).
- [Before and after the modelling pass](../screenshots/index.html) ([after notes](../screenshots/after/README.md)).
- [Modelling notes](../MODELLING.md) — which sheet produced which model, and what was deliberately not modelled.

## Rules

- 1 Blender unit = 1 metre; preserve OSM footprints, named streets and positions. Use OSM heights when available; estimates are labelled.
- CC0 first for reusable assets; Commons CC BY / BY-SA references are cited individually. Commercial/stock photos are linked only and not redistributed.
- Local thumbnails over 1200 px are resized and re-encoded as JPEG (no cropping or colour grading); originals are linked. Four older repository copies were already resized/recompressed.
- No real logos or real plates. Invented KDK/KDM plates and sponsor boards only. No gameplay, controls, UI, traffic, map layout, road or building footprint changes.
- The photo set is not falsely marked complete: slots without a verified image are explicitly search targets. Select and verify those before modeling.
- No reference photo was used as a texture, and no GLB/FBX or Blender source was created: the models are code-built Three.js geometry in `src/world/geometry/landmarks.ts`. The reference stage itself created no models; the modelling pass that followed is recorded in [MODELLING.md](../MODELLING.md).
'''
    (OUT/'README.md').write_text(readme,encoding='utf-8')
    make_pdf()
    print(f'{len(DATA)} sheets; {sum(len(i["refs"]) for i in DATA)} targets; {sum(bool(r.get("local")) for i in DATA for r in i["refs"])} embedded thumbnails.')


if __name__ == '__main__':
    main()
