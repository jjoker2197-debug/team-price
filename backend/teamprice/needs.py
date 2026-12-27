"""Turns what a person says ("I need 15 litres of cooking oil by Friday, under 2500") into a clear need.

data/needs.txt is a hand-made list of what people buy together. The first app's item list (about 1,200 things, everyday ones
in 25 languages) stands behind it. A thing is only named when its words are clearly there; otherwise the person's own words
become the title and close things are offered as a question. The person sees everything it understood and can change it.
"""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

from .deal import exponent
from .know.amounts import parse_amount
from .know.guide import SCALE, default_scale, load_fx, load_guide
from .know.taxonomy import Catalogue, Item, _similar, _split_no_space, normalise
from .know.textnorm import has_no_space_script, norm
from .places import clean

DATA = Path(__file__).resolve().parent.parent / "data"

# Measures people buy in packs of a size ("a 15 litre tin"); everything else is counted ("2 lamps").
UNIT_WORDS = {
    "kg": "kg kgs kilo kilos kilogram kilograms kilogramme किलो किग्रा কেজি கிலோ కిలో કિલો ಕಿಲೋ കിലോ ਕਿਲੋ کلو كيلو كجم кг กก 公斤 キロ 킬로",
    "g": "g gm gms gram grams gramme ग्राम গ্রাম கிராம் గ్రాములు ગ્રામ ಗ್ರಾಂ ഗ്രാം ਗ੍ਰਾਮ گرام جرام гр г",
    "litre": "l lt ltr ltrs litre litres liter liters litro litros लीटर লিটার லிட்டர் లీటర్ લિટર ಲೀಟರ್ ലിറ്റർ ਲੀਟਰ لیٹر لتر ลิตร литр литров リットル",
    "ml": "ml millilitre milliliter मिली",
    "metre": "m mtr metre metres meter meters मीटर",
    "sq_ft": "sqft sft वर्गफुट",
    "bag": "bag bags sack sacks bora bori बोरी बोरा",
    "dozen": "dozen dozens दर्जन",
}
_UNIT_OF = {w: unit for unit, line in UNIT_WORDS.items() for w in line.split()}
_AMOUNT = re.compile(r"(?:(?<![\w.,])|(?<=[฀-໿က-႟ក-៿぀-ヿ㐀-鿿가-힯]))(\d{1,5}(?:[.,]\d{1,3})?)\s*(sq\.?\s?ft|square\s?f(?:ee|oo)?t|" + "|".join(
    sorted(map(re.escape, _UNIT_OF), key=len, reverse=True)) + r")(?:(?!\w)|(?=[฀-໿က-႟ក-៿぀-ヿ㐀-鿿가-힯]))")  # "25kg大米": no space there
_MONEY_SIGN = re.compile(r"(?:₹|\$|€|£|¥|₦|৳|₱|₩|฿|₫|₺|₽|\b(?:rs\.?|inr|kes|ksh|ngn|usd|eur|gbp|aed|sar|rp|rm|r\$))\s?(\d[\d,. ]*\d|\d)\s*(k\b)?"
                         r"|(\d[\d,.]*\d|\d)\s*(k\b)?\s?(?:rs\b|rupees?\b|rupaye\b|रुपये|रुपए|रु\b|₹|€|£|₽|₫|dollars?\b|euros?\b|pounds?\b|inr\b|usd\b|eur\b|gbp\b|naira\b|shillings?\b|taka\b|टाका)")
_BUDGET = re.compile(r"(?:under|below|less than|up to|upto|max(?:imum)?|within|budget(?: of| is)?|not more than|menos de|moins de|unter)\s+(\d[\d,.]*\d|\d)\s*(k\b)?")
# what is left of "under 80 rupees", "unter 30 €", "500 रुपये से कम" when the money is taken out
_LIMIT = re.compile(r"\b(?:under|below|less than|up to|upto|max(?:imum)?|within|budget(?: of| is)?|not more than|for|at|around|about|unter|bis zu|bis|höchstens|menos de|por menos de|hasta|máximo|"
                    r"moins de|jusqu à|jusqu a|maximum|meno di|sotto|fino a|até|abaixo de|minder dan|onder|tot|poniżej|do|sub|până la|под|до|меньше|менее|не дороже|нижче|under|upp till|"
                    r"di bawah|hingga|maksimal|dưới|chini ya|κάτω από|έως|تحت|أقل من|حتى|زیر|تا|अधिकतम|ไม่เกิน)\s*$")
_LIMIT_AFTER = re.compile(r"^\s*(?:से कम|के अंदर|के नीचे|तक|में|se kam|ke andar|ke niche|tak|या पेक्षा कमी|च्या आत|এর নিচে|এর মধ্যে|থেকে কম|altında|altı|kadar|alatt|ig|以下|以内|以下の|以内の|이하|미만|سے کم|تک)(?!\w)")
_FILLER = re.compile(r"\b(?:hi|hello|hey|please|pls|i|we|you|need|needs|needed|want|wants|wanted|would like|like to|looking|look for|find me|get me|buy|purchase|order|"
                     r"book|some|my|our|your|his|her|is|are|am|the|a|an|at home|for home|at my home|to|yearly|its|it|have|has|gets|get|done|cheap|cheaper|best|good|new|price|"
                     r"near me|nearby|in my area|asap|urgent|urgently|broken|not working|mujhe|mereko|muje|chahiye|chaiye|karwana|karwani|karana|hai|ka|ki|ke|mera|meri|"
                     r"necesito|quiero|busco|un|una|je veux|j ai besoin de|ich brauche|preciso de|quero|nahitaji|saya butuh|saya perlu)\b"
                     r"|(?<!\S)(?:मुझे|मेरे|मेरा|मेरी|हमें|चाहिए|चाहिये|करवाना|करवानी|कराना|है|हैं|का|की|के|को|लिए|আমার|লাগবে|চাই|எனக்கு|வேண்டும்|నాకు|కావాలి|أريد|أحتاج)(?!\S)")  # whole words only: "टंकी" ends like "की"
_SPLIT = re.compile(r"\s*(?:[;\n+]|,(?!\d)|\band\b|&|\baur\b|\bor\b|(?<!\S)(?:और|तथा|এবং)(?!\S)|\by\b|\bet\b|\bund\b|\be\b| و )\s*")
_DAYS = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6,
         "सोमवार": 0, "मंगलवार": 1, "बुधवार": 2, "गुरुवार": 3, "शुक्रवार": 4, "शनिवार": 5, "रविवार": 6}
_WHEN = re.compile(r"\b(?:(?:by|on|before|this|next|until|till)\s+)?(today|tonight|now|immediately|tomorrow|day after tomorrow|weekend|"
                   + "|".join(d for d in _DAYS if d.isascii()) + r"|this week|next week|this month)\b|(?<!\S)(आज|कल|" + "|".join(d for d in _DAYS if not d.isascii()) + r")(?: तक| को| से पहले)?(?!\S)")  # not in चॉकलेट
_HOUR = 3600
# Words that describe a thing without changing what it is: "fresh rice" is rice, but a "rice cooker" is not.
_TO_BUY = re.compile(r"\b(?:new|buy|purchase|nuevo|nueva|neue|novo|nova|naya|nayi)\b|(?<!\S)(?:नया|नयी|नई)(?!\S)|खरीद")
_HARMLESS = set("""fresh organic big small large medium family house home kid kids school full half double single branded brand original
quality good pure natural white black red blue green yellow brown silver gold gray grey local daily weekly monthly every month week year per day
1st 2nd first second old new used split window inverter fast faster quick simple basic electric automatic smart people person persons members
flat apartment villa office shop room rooms bhk floor two one three four five six star ton set pair piece pieces pack packs packet packets box boxes
tin tins bottle bottles nos no pcs of for with in on at by the and samsung lg sony apple whirlpool bosch daikin voltas haier godrej xiaomi mi
nike adidas bata tata fortune aashirvaad india gate amul hero honda bajaj tvs yamaha suzuki hyundai toyota maruti ford bmw""".split())
# Names of makers and models. They never change what a thing is, but the person means exactly this one, so they are always kept.
_BRANDS_SAID = """samsung lg sony whirlpool bosch daikin voltas haier godrej xiaomi redmi realme oppo vivo oneplus nokia motorola iphone galaxy pixel macbook ipad dell hp lenovo asus acer
nike adidas puma reebok bata skechers crocs campus titan casio fastrack rolex hero honda bajaj tvs yamaha suzuki hyundai toyota maruti tata mahindra kia ford bmw audi mercedes skoda volkswagen renault nissan
activa jupiter splendor pulsar apache scooty ntorq fascino swift baleno creta alto wagonr innova fortuner nexon
aashirvaad pillsbury fortune saffola dhara sundrop patanjali daawat kohinoor amul nandini aavin britannia parle nestle maggi haldiram bikaji mdh everest catch bisleri aquafina kinley pepsi coca
surf ariel tide rin vim harpic lizol colgate pepsodent dove lux pampers huggies mamypoko cerelac pedigree whiskas drools
ultratech ambuja acc dalmia birla ramco jsw asian berger dulux nerolac fevicol fevikwik jaquar cera hindware kohler parryware supreme astral finolex havells polycab anchor philips syska crompton orient usha
kent aquaguard eureka livpure prestige hawkins pigeon butterfly bluestar carrier hitachi panasonic toshiba onida ifb luminous exide amaron mrf ceat apollo michelin bridgestone jio airtel vodafone bsnl
hp indane ikea nilkamal sleepwell wakefit duroflex kurlon ncert cbse icse""".split()
_BRAND_NAMES = re.compile(r"\b(?:india gate|royal enfield|blue star|act fibernet|asian paints|coca cola)\b")
_NUMBERS = {"half": "0.5", "आधा": "0.5", "one": "1", "ek": "1", "एक": "1", "two": "2", "do": "2", "दो": "2", "three": "3", "teen": "3", "तीन": "3", "four": "4", "char": "4", "चार": "4",
            "five": "5", "paanch": "5", "panch": "5", "पांच": "5", "पाँच": "5", "six": "6", "छह": "6", "seven": "7", "सात": "7", "eight": "8", "आठ": "8", "nine": "9", "नौ": "9", "ten": "10", "das": "10", "दस": "10",
            "twelve": "12", "fifteen": "15", "twenty": "20", "बीस": "20", "fifty": "50", "पचास": "50", "hundred": "100", "सौ": "100"}
# "two kg": a number word in front of a measure. ("do" and "teen" are also English words, so alone they are no numbers.)
_NUMBER_OF = re.compile(r"(?<!\S)(" + "|".join(sorted(_NUMBERS, key=len, reverse=True)) + r")\s+(?=(?:" + "|".join(sorted((re.escape(w) for w in _UNIT_OF if len(w) > 1), key=len, reverse=True)) + r")(?!\S))")
_A_UNIT = re.compile(r"(?<!\S)an?\s+(?=(?:kilo|kilogram|litre|liter|dozen|bag|sack|metre|meter)(?!\S))")
# Other words for the same thing. Whatever a person says beyond these and the title is kept as a detail: "toor dal" is not
# just "dal", and a "leaking tap" is what the plumber has to know.
_SAME_SAID = """ac air conditioner conditioning aircon service services servicing repair repairs repairing fix fixing fit fitting fitted installation install refill filling
refrigerator fridge washer purifier filter ro television tv heater geyser house home flat apartment clean cleaning cleaner cleaned wash washing couch sofa carpet rug rodent rat mouse mice
plumber plumbing electrician electrical carpenter carpentry gardener gardening garden painter paint painting junk rubbish waste trash removal packer mover shifting moving move company locksmith
cctv camera cameras security surveillance laundry dry curtain stitching made make solar system power panel rooftop borewell bore well drilling elevator lift maintenance mason bricklayer
car bike motorcycle motorbike bicycle cycle tyre tire driving drive lesson lessons learn school class classes cab van transport office daily monthly every day
rice atta aata chakki flour wheat sugar cheeni chini chawal dal daal lentils pulses oil edible cooking khane tel ghee milk doodh roz delivery paneer cottage cheese vegetables vegetable veg sabzi sabji box fresh
fruit fruits onion onions pyaz pyaaz potato potatoes aloo aaloo tomato tomatoes tamatar mango mangoes aam apples seb egg eggs anda ande tray chicken meat mutton goat fish machli spices masala coffee tea chai patti powder
groceries grocery ration kirana provisions drinking water can cans jar tiffin dabba pizza pizzas cake birthday sweets mithai diapers diaper nappies nappy baby detergent toilet roll rolls paper
lpg cylinder bottle electricity energy plan tariff inverter battery generator genset internet broadband wifi wi fi connection mobile phone smartphone laptop notebook computer printer ink cartridge
cooler fan fans stove cooktop hob mixer bed mattress wardrobe almirah cupboard closet desk table chair sheet sheets bedsheet bedsheets cement steel bar bars rod rods tmt rebar saria brick bricks tile tiles tank led bulb bulbs light
books book textbooks text course uniform dress bag stationery supplies tuition tutor coaching exam preparation language toy toys photographer photography photo catering caterer halwai decoration decorator tent shamiana dj sound
mehndi mehendi henna artist makeup haircut hair cut barber hairdresser gym fitness club membership yoga teacher swimming swim clothes shoes tailor tailoring taxi trip hire rent bus holiday tour package vacation airport ride drop transfer
pet plants plant fertiliser fertilizer seeds seed animal cattle feed tractor harvesting harvester tax return itr filing income accountant printing print website web design glasses eyeglasses spectacles specs eye body full health check up checkup
fontanero plombier klempner encanador electricista electricien elektriker eletricista carpintero menuisier pintor jardinero mudanza umzug limpieza casa aceite cocina oliva bombona garrafa gas mitungi gesi heizol aire acondicionado nevera
lavadora televisor cama colchon matelas matratze cemento ladrillos varilla libros escolares vitabu uniforme escolar utiles nachhilfe fotografo corte pelo gimnasio zapatos gafas semillas mbegu mbolea fertilizante verduras frutas pastel
cumpleanos autoescuela casco albanil paneles solares unga""".split()
_COUNT_WORD = re.compile(r"(" + "|".join(sorted((w for w in _NUMBERS if w not in ("half", "आधा", "do", "teen", "das", "char", "one", "ek", "एक")), key=len, reverse=True)) + r")(?=\s)")
# "2 lamps" are two of them; in "3 phase motor" or "100 mbps internet" the number says what it is.
_COUNT = re.compile(r"(\d{1,5})\s+(?!(?:btu|rpm|psi|cc|lumens?|thread|karats?|carats?|channel|pin|blade|core|stroke|way|speed|class|grade|std|standard|percent|km|kms|miles?|am|pm|acres?|trips?|x|inch(?:es)?|bhk|tons?|star|seater|doors?|burner|wheeler|phase|layer|ply|hp|kw|kva|kwh|watts?|w|v|volts?|amps?|ah|mah|mbps|gbps|gb|tb|mp|mm|cm|ft|feet|foot|"
                    r"hours?|hrs?|days?|nights?|weeks?|months?|years?|yrs?|minutes?|mins?|rooms?|floors?|persons?|people|guests?|kids|children|adults|th|st|nd|rd)(?!\w))(?=\D)")
# "3 bags of 25 kg", "20 litre water 10 cans", "2 x 5 kg": how many of them, and how big each one is.
_EACH = r"(?:bags?|sacks?|cans?|bottles?|packets?|pkts?|packs?|tins?|jars?|box(?:es)?|drums?|cylinders?|pieces?|pcs|pc|units?|nos?|बोरी|बोरे|पैकेट|डिब्बे|बोतल)"
_TIMES = re.compile(rf"(?<!\S)(\d{{1,3}})\s*(?:x|×|\*|{_EACH}(?:\s+of)?)\s*(?=\d)|(?<=\s)(?:x|×|\*)\s*(\d{{1,3}})(?!\S)|(?<=\s)(\d{{1,3}})\s*{_EACH}(?!\S)")
# What a thing is sold by, said with a number: "catering for 80 people", "gym 6 months", "taxi for 3 days".
_SOLD_BY = {unit: re.compile(rf"(?:(?<!\S)(?:for|के लिए)\s+)?(?<!\S)(\d{{1,5}})\s*(?:{words})(?!\S)") for unit, words in {
    "person": "people|persons?|guests?|pax|heads?|kids|children|adults|plates?|log|logon|mehman|लोग|लोगों|मेहमान|मेहमानों|बच्चे|बच्चों|personas|personnes|personen|pessoas|watu",
    "month": "months?|mahine|mahina|महीने|महीना|meses|mois|monate", "day": "days?|din|दिन|dias|jours|tage|siku", "hour": "hours?|hrs?|ghante|ghanta|घंटे|घंटा|horas|heures|stunden",
    "acre": "acres?|ekad|एकड़|एकड"}.items()}
_SOLD_BY["plate"] = _SOLD_BY["person"]
_TRAY = re.compile(r"(?<!\S)(?:trays?|crates?|ट्रे)(?!\S)")
_WEIGHED = ("kg", "g", "litre", "ml", "metre", "sq_ft")
_CONTAINER = re.compile(r"^(?:(packs?|packets?|pkts?|pieces?|pcs|pc|nos?|units?|box|boxes|cans?|jars?|tins?|bottles?|sets?|pairs?)\s+of|(packs|packets|pkts|pieces|pcs|nos|units|boxes|cans|jars|tins|bottles|sets|pairs))\s+(?=\S)")
# The price guide's short words for its groups -> headings people understand
_HEADINGS = {"car": "Cars and car care", "tractor": "Tractor repair", "pump": "Pump repair", "phone": "Phone repair and care", "laptop": "Laptop repair", "fridge": "Fridge repair", "any": "Visits and checks", "tv": "TV repair", "microwave": "Microwave repair",
             "inverter": "Inverter repair", "main": "Main dishes", "snack": "Snacks", "sweet": "Sweets", "drink": "Drinks", "charges": "Extra charges", "staples": "Rice, flour, sugar and other basics", "liquid": "Oil, milk and other liquids", "produce": "Fruit and vegetables",
             "packaged": "Packaged food", "gas": "Gas for vehicles", "cylinder": "Cooking gas by the cylinder", "ev": "Charging electric vehicles", "station": "At the fuel station", "ride": "Rides by distance", "trip": "Trips and fares", "flight": "Flights", "rental": "Vehicles for hire",
             "room": "Hotel rooms", "service": "Services and repairs", "device": "Phones, computers and other devices", "repair": "Repairs and fitting", "buy": "Machines for the home", "contract": "Yearly care contracts", "staff": "Help at home by month", "hourly": "Help by the hour",
             "material": "Building material", "piece": "Building material by the piece", "weight": "By weight", "bulk": "Sand, stone and other loads", "area": "By area", "work": "Building work", "job": "Workers and jobs", "fixed": "Fixed monthly charges", "telecom": "Phone and internet",
             "once": "New connections and one-time charges", "accessory": "Bags, belts and accessories", "stitching": "Stitching and tailoring", "treatment": "Hair, skin and care", "product": "Beauty products", "metal": "Gold and silver", "item": "Furniture and pieces", "fee": "Fees",
             "term": "Fees by term", "supplies": "Paper, pens and supplies", "ticket": "Tickets", "member": "Memberships", "goods": "Goods", "care": "Care and visits", "input": "Seeds and fertiliser", "supply": "Farm supplies", "parcel": "Parcels", "legal": "Lawyers and papers",
             "government": "Government papers", "business": "Business services", "finance": "Bank services", "small": "Small machines", "gear": "Sports and riding gear", "world": "Dishes of the world", "more": "More", "hire": "Machines for hire", "words": "Translation and writing"}
# Nothing here is sold through a team: the law treats these differently in every country, and app stores do not allow them.
_NOT_HERE = re.compile(r"\b(?:(?:hand|shot)?guns?|pistols?|rifles?|weapons?|ammunition|ammo|bullets?|grenades?|explosives?|fireworks?|cigarettes?|cigars?|tobacco|vapes?|vaping|e cigarettes?|"
                       r"gutkha|hookah|alcohol|whisky|whiskey|vodka|rum|beer|wine|liquor|daru|sharab|drugs?|cannabis|weed|marijuana|ganja|cocaine|heroin|opium|steroids?|"
                       r"antibiotics?|prescription|medicines?|tablets for|viagra|sex|escorts?|porn|gambling|betting|casino|lottery|loans?|insurance|mediclaim|crypto|bitcoins?|forex|"
                       r"(?:puppy|puppies|kittens?|parrots?)(?! (?:food|milk|cage|toys?|bed|bowls?|litter|shampoo|pads?|treats?|collar|leash|training|vaccin\w*|grooming|clothes|carrier|pellets|seeds?)\b)|ivory|kidneys?|organs?|passports?(?! (?:size|photos?|covers?|holders?|cases?|wallets?|pouch(?:es)?|bags?|forms?|applications?|appointments?|renewals?)\b)|fake|counterfeit|first copy|replica|stolen|hack(?:ed|ing)?)\b"
                       r"|(?<![ऀ-ॿ])(?:शराब|सिगरेट|बीड़ी|तंबाकू|बंदूक|दवाई|दवाइयां|दवाइयाँ|दवा|बीमा)(?![ऀ-ॿ])")
# Harmless things with such a word in their name; they are taken out before the list above is asked. "Glue gun and pistol" is still refused, for the pistol.
_FINE = re.compile(r"\b(?:(?:glue|nail|heat|water|spray|massage|toy|staple|caulk(?:ing)?|silicone|grease|paint|air blow|bubble|tattoo|soldering|sealant|label|price tag|tag|rivet|foam|temperature|thermometer|infrared|barcode|confetti) (?:guns?|pistols?)|"
                   r"gun (?:metal|grey|gray|powder (?:tea|podi|idli|dosa|masala|chutney))|pistol grips?|shot ?gun (?:mics?|microphones?)|"
                   r"bullet (?:journals?|points?|trains?|bikes?|motorcycles?|cctv|cameras?|blenders?|mixers?|chill?i(?:es)?|service|servicing|repair|silencer|tyres?|seats?|mirrors?|for rent|on rent|\d{3})|(?:royal enfield|enfield|magic|nutri|cctv) bullet|"
                   r"cigar box(?:es)?|cigarette (?:lighter (?:sockets?|adapters?|plugs?|chargers?)|pants|trousers|smell|stains?)|tobacco (?:free|brown|colou?r(?:ed)?|smell|stains?)|vape detectors?|"
                   r"(?:rubbing|isopropyl|surgical|cetyl) alcohol|alcohol (?:free|wipes?|swabs?|pads?|based|inks?|markers?|testers?|thermometers?)|(?:root|ginger) beers?|beer (?:batter(?:ed)?|bread|mugs?|glass(?:es)?|shampoo)|"
                   r"rum (?:cakes?|balls?|raisins?|flavou?r(?:ed)?|essence)|wine (?:glass(?:es)?|racks?|vinegar|colou?r(?:ed)?|red|shade|openers?|coolers?|fridges?|cabinets?|stoppers?|grapes)|"
                   r"weed (?:killers?|control|cutters?|cutting|trimmers?|remov\w+|mats?|barriers?|membranes?|fabric|pullers?|sprayers?|spraying|eaters?|whackers?|wackers?)|(?:sea|pond|anti|garden|lawn|remove|pull|cut|clear) weed|weed the|"
                   r"drug ?stores?|drug (?:free|tests?|testing)|(?:medicine|pill) (?:box(?:es)?|balls?|cabinets?|chests?|organi[sz]ers?|bags?|cups?|droppers?|dispensers?|pouch(?:es)?|racks?|trolleys?)|(?:antibiotic|steroid|hormone) free|"
                   r"prescription (?:glass(?:es)?|sunglasses|lens(?:es)?|spectacles|specs|goggles|eyewear|frames?|pads?)|sex education|same sex|(?:escorts?) (?:tractors?|kubota)|ford escorts?|(?:police|security|airport|school) escorts?|"
                   r"casino (?:theme(?:d)?|party|night)|loan of|insurance (?:papers?|documents?|files?|folders?|included)|(?:with|including|transit|goods) insurance|"
                   r"kitten heels?|parrot (?:green|colou?r(?:ed)?)|(?:puppy|kitten|parrot) (?:cakes?|themes?|costumes?|stickers?|posters?|paintings?|school|gates?|harness(?:es)?)|"
                   r"ivory (?:paint|colou?r(?:ed)?|white|cream|shade|sarees?|silk|satin|lace|walls?|dress(?:es)?|gowns?|fabric|cloth|curtains?|sofas?|leather|tiles?|marble|paper|cards?|carpets?|rugs?|sherwanis?|lehengas?|coast)|(?:colou?r|in|faux) ivory|"
                   r"kidney (?:beans?|shaped?|trays?|dish(?:es)?|function|tests?|profile|masala|fry|curry|pies?|scans?|ultrasound|check ?ups?)|(?:lamb|goat|mutton|beef|pork|ox|sheep|chicken|calf|steak and) kidneys?|"
                   r"(?:mouth|pipe|church|electric|electronic|barrel|reed|keyboard) organs?|organ (?:music|players?|repair|tuning|lessons?|teachers?|meat|stools?)|"
                   r"fake (?:plants?|flowers?|grass|trees?|leaves|ivy|nails?|lash(?:es)?|eyelash(?:es)?|fur|leather|beards?|moustaches?|snow|blood|tattoos?|tan)|replica models?|hack ?saws?|ethical hacking|"
                   r"(?:no|not|non|never|without) (?:a |any )?(?:fakes?|replicas?|counterfeit|first copy|alcohol|tobacco|drugs?|medicines?|antibiotics?|steroids?|insurance|loans?|weapons?|stolen))\b"
                   r"|(?:कॉकरोच|तिलचट्टे|कीट|कीड़े|कीड़ों|दीमक|चूहे|मच्छर|खरपतवार|पौधों|पौधे|फसल|खेत|घास)(?: (?:की|के|पर|में|मारने|लिए))* (?:दवाई|दवा)(?![ऀ-ॿ])|(?<![ऀ-ॿ])(?:दवाई|दवा)(?: का)? (?:छिड़काव|छिड़कना|का डिब्बा|डिब्बा)")
# What nobody may write to the others either. Talk is freer than the list of things: "Is insurance included?" and "Is it fake?" are good questions.
_NOT_SAID = re.compile(r"\b(?:(?:hand|shot)?guns?|pistols?|rifles?|weapons?|ammunition|ammo|grenades?|explosives?|cigarettes?|gutkha|vapes?|whisky|whiskey|vodka|cannabis|marijuana|ganja|cocaine|heroin|opium|viagra|sex|escorts?|porn|gambling|betting|casino|lottery|"
                       r"(?:personal|instant|quick|easy|cheap) loans?|crypto|bitcoins?|forex|stolen|counterfeit|hacked)\b|(?<![ऀ-ॿ])(?:शराब|सिगरेट|बीड़ी|तंबाकू|बंदूक)(?![ऀ-ॿ])")


@dataclass
class Thing:
    """Something people buy together."""
    code: str
    title: str
    kind: str      # goods | service | monthly
    theme: str     # which photo and shops it goes with
    unit: str
    sizes: list[str]
    shops: list[str]
    names: dict[str, str]
    known: bool    # from the hand-made list needs.txt
    group: str = ""  # the heading it stands under
    where: tuple[str, ...] = ()  # countries where it is mostly wanted; nothing = everywhere


@dataclass
class Usual:
    low: int
    high: int
    basis: str     # "real": prices found in shops of this country; "guide": a written estimate
    sources: list[dict]


def _words(text: str) -> list[str]:
    """Words to compare, plurals and singulars alike."""
    out = []
    for w in normalise(text).split():
        for part in (_split_no_space(w) if has_no_space_script(w) else [w]):
            if part.isascii() and len(part) > 3 and part.endswith("s") and not part.endswith("ss"):
                part = part[:-3] + "y" if part.endswith("ies") and len(part) > 4 else part[:-1]
            out.append(part)
    return out


_BRANDS = {w for b in _BRANDS_SAID for w in _words(b)}
_SAME = {w for s in _SAME_SAID for w in _words(s)} | {"of", "for", "with", "in", "on", "at", "by", "the", "and", "from", "piece", "pack", "packet", "set", "pair", "no"}
_HARMLESS |= _BRANDS | set("size gb tb ram inch mbps gbps kw hp model colour color number no. litre kg".split())
_QUIET = set("""a an the of for and to in on at by with per no de di del da dos das du des la le el los las les il lo gli una uma un une der die den dem ein eine einen het een van von voor für mein meine meinen mijn mi mis mon ma mes meu
minha mio mia para pour por na dla для на мой мою мне из від для мій ang ng sa ko i y и та und et का की के को है हैं में से और लिए""".split())


class Needs:
    def __init__(self, data: Path = DATA):
        cat = Catalogue.load(data / "catalogue.csv", data / "synonyms.csv")
        guide = load_guide(data / "world_guide.txt")
        cat.add([item for item, *_ in guide])
        by_name = {i.name_en: i for i in cat.items}
        self.item_prices: dict[str, tuple[float, float, float, list[dict]]] = {i.code: (lo, hi, sc, []) for i, lo, hi, sc in guide if i.unit != "percent"}
        self._read_real(data / "real_prices.csv", cat)
        self.fx = load_fx(data / "fx_rates.csv")
        self.level: dict[str, tuple[str, float]] = {}
        with open(data / "price_levels.csv", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(line for line in f if not line.startswith("#")):
                self.level[r["country_code"]] = (r["currency"], float(r["per_rupee"]))

        self._same = set(_SAME)                     # and the names of all things in other languages
        self.things: dict[str, Thing] = {}
        self.price_of: dict[str, str] = {}          # thing -> item whose usual price it has
        self._phrases: dict[str, list[tuple[frozenset, str, bool]]] = {}  # word -> (all words of the phrase, thing, hand-made)
        self.words_of: dict[str, list[str]] = {}    # thing -> everything it is called
        group = ""
        for no, raw in enumerate((data / "needs.txt").read_text(encoding="utf-8").splitlines(), 1):
            if raw.startswith("## "):
                group = raw[3:].strip()
            if not raw.strip() or raw.startswith("#"):
                continue
            title, kind, theme, unit, sizes, shops, item, words = (c.strip() for c in raw.split(" | "))
            code = "T-" + re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
            if code in self.things or (item != "-" and item not in by_name):
                raise ValueError(f"needs.txt:{no}: {title!r} is there twice, or its price item {item!r} is unknown")
            phrases = [w.strip() for w in words.split(";") if w.strip()]
            names = {}
            if item != "-":
                self.price_of[code] = by_name[item].code
                if norm(by_name[item].name_en) == norm(title):
                    names = _names(by_name[item])
                    phrases += [n for ns in by_name[item].names_by_lang.values() for n in ns]
                    self._same |= {w for ns in by_name[item].names_by_lang.values() for n in ns for w in _words(n)}
            self._same |= {w for p in phrases if not p.isascii() for w in _words(p)}
            hindi = next((p for p in phrases if re.search("[\u0900-\u097f]", p)), None)
            if hindi and "hi" not in names:
                names["hi"] = hindi
            self.things[code] = Thing(code, title, kind, theme, unit, sizes.split(","), shops.split(";"), names, True, group)
            for p in [title, *phrases]:
                self._learn(p, code, True)
        for i in cat.items:
            if i.unit == "percent" or i.category in ("any", "health") or i.name_en in _SKIP or not self.allowed(i.name_en):
                continue
            self.things[i.code] = Thing(i.code, i.name_en, kind_of(i), i.theme, i.unit, ["1"], [], _names(i), False, _HEADINGS.get(i.subcategory, i.subcategory.replace("_", " ").capitalize()))
            self.price_of[i.code] = i.code
            for name in i.names:
                self._learn(name, i.code, False)
        self._read_more(data / "things")

    def _read_more(self, folder: Path) -> None:
        """The long lists: thousands of things of every kind and country (checked by tools/check_things.py)."""
        by_title = {norm(t.title): c for c, t in reversed(self.things.items())}
        head: list[str] = []
        for path in sorted(folder.glob("*.txt")):
            for raw in path.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if not line or line.startswith("# "):
                    continue
                cells = [c.strip() for c in line.removeprefix("##").split("|")]
                if line.startswith("##"):
                    head = cells
                    continue
                group, theme, kind, unit, sizes, shops, scale = head
                names, low, high, where = cells
                title, *others = [n.strip() for n in names.split(";") if n.strip()]
                if not self.allowed(title):
                    continue
                code = by_title.get(norm(title))
                if not code:
                    code = "M-" + re.sub(r"[^a-z0-9]+", "-", norm(title)).strip("-")
                    if code in self.things:
                        continue
                    hindi = next((n for n in others if re.search("[\u0900-\u097f]", n)), None)
                    self.things[code] = Thing(code, title, kind, theme, unit, [s.strip() for s in sizes.split(",")], [s.strip() for s in shops.split(";")],
                                              {"hi": hindi} if hindi else {}, False, group, tuple(w.strip() for w in where.split(",") if w.strip()))
                    by_title[norm(title)] = code
                if self.price_of.get(code) not in self.item_prices and low != "-":
                    self.item_prices.setdefault(code, (float(low), float(high), SCALE[scale], []))
                    self.price_of[code] = code
                self._same |= {w for n in others if not n.isascii() for w in _words(n)}
                known = {norm(w) for w in self.words_of.get(code, [])}
                for n in [title, *others]:
                    if norm(n) not in known and self.allowed(n):
                        self._learn(n, code, False)

    def _read_real(self, path: Path, cat: Catalogue) -> None:
        """Prices collected in India with their source. They take the place of the written guide there."""
        rows: dict[str, list[dict]] = {}
        with open(path, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(line for line in f if not line.startswith("#")):
                rows.setdefault(r["item_code"], []).append(r)
        for code, rs in rows.items():
            item = cat.by_code.get(code)
            if item:
                self.item_prices[code] = (min(float(r["low"]) for r in rs), max(float(r["high"]) for r in rs), default_scale(item),
                                          [{"name": r["source"], "url": r["url"], "on": r["checked_on"]} for r in rs])

    def _learn(self, phrase: str, code: str, known: bool) -> None:
        self.words_of.setdefault(code, []).append(phrase)
        words = frozenset(w for w in _words(phrase) if w not in _QUIET)
        for w in words:
            self._phrases.setdefault(w, []).append((words, code, known))

    def thing(self, code: str | None) -> Thing | None:
        return self.things.get(code or "")

    # ---------------------------------------------------------------- the usual price
    def usual(self, code: str | None, unit: str, size: str, cc: str, currency: str) -> Usual | None:
        """The usual price of one pack in smallest units, two digits exact, or None when it is not known.

        In India: collected shop prices where there are some. Elsewhere, and for the rest: India's range x exchange rate
        x (how much dearer everyday life is there ^ how local the work is), which is only a rough guide and says so.
        """
        thing, item = self.thing(code), self.price_of.get(code or "")
        row, rate, level = self.item_prices.get(item or ""), self.fx.get(currency), self.level.get(cc)
        home = cc == "IN" and currency == "INR"
        if not thing or not row or not home and (not rate or not level or level[0] != currency):
            return None
        amount = Decimal(size)
        if unit in ("g", "ml"):
            unit, amount = {"g": "kg", "ml": "litre"}[unit], amount / 1000
        if {unit, thing.unit} == {"dozen", "piece"}:
            unit, amount = thing.unit, amount / 12 if unit == "piece" else amount * 12
        if unit != thing.unit:
            return None
        low, high, scale, sources = row
        factor = float(amount) * 10 ** exponent(currency) * (1 if home else rate * (level[1] / rate) ** scale)
        return Usual(_two_digits(low * factor), _two_digits(high * factor), "real" if sources and home else "guide",
                     sources[:3] if home else [])

    # ---------------------------------------------------------------- understanding
    def allowed(self, *texts: str) -> bool:
        """May people buy this together?"""
        return not any(_NOT_HERE.search(_FINE.sub(" ", normalise(t))) for t in texts)

    def sayable(self, *texts: str) -> bool:
        """May people write this to each other?"""
        return not any(_NOT_SAID.search(_FINE.sub(" ", normalise(t))) for t in texts)

    def understand(self, text: str, currency: str, now: int, tz_minutes: int = 0) -> list[dict]:
        """One or more needs in the order they were said. Empty only for a text without words."""
        written = {w.casefold().replace("i\u0307", "i"): w for w in re.findall(r"[^\s,.;?!]+", clean(text, 400))}  # "iPhone", as the person wrote it
        said, budget = _money(norm(clean(text, 400)), currency)
        ends = _when(said, now, tz_minutes)
        said = _WHEN.sub(" ", said)
        whole = self._one(said)
        found = [whole] if whole else []
        parts = [p for p in _SPLIT.split(said) if _words(_FILLER.sub(" ", _AMOUNT.sub(" ", p)))]
        if len(parts) > 1 and whole:
            each = [self._one(p) for p in parts[:6]]
            # "packers and movers" is one thing: split only when every part is known, and the parts are different things.
            if all(e and e["code"] for e in each) and not (whole["code"] and whole["words_used"] > max(e["words_used"] for e in each)):
                found = each
        out: list[dict] = []
        for need in found:
            if need["code"] and any(o["code"] == need["code"] and o["size"] == need["size"] for o in out):
                continue
            for key in ("details", "title", "said"):
                if key != "title" or not need["code"]:
                    again = " ".join(written[w[:-1].casefold()] + "," if w.endswith(",") and w[:-1].casefold() in written else written.get(w.casefold(), w) for w in need[key].split(" "))
                    need[key] = again[:1].upper() + again[1:] if again.split(" ")[0].islower() else again
            out.append({**need, "budget_minor": budget if len(found) == 1 else None, "ends_at": ends})
        return out

    def _one(self, part: str) -> dict | None:
        part = _A_UNIT.sub("1 ", _NUMBER_OF.sub(lambda n: _NUMBERS[n.group(1)] + " ", part))
        size, unit, qty, rest = None, "", 1, part
        amounts = list(_AMOUNT.finditer(part))
        weighed = next((a for a in amounts if _UNIT_OF.get(a.group(2)) in _WEIGHED), None)
        times = _TIMES.search(part) if weighed else None
        if times and (times.end() <= weighed.start() or times.start() >= weighed.end()):
            qty = max(1, int(next(filter(None, times.groups()))))
            part = part[:times.start()] + " " * (times.end() - times.start()) + part[times.end():]
            weighed = _AMOUNT.search(part)
        m = weighed if qty > 1 else amounts[0] if amounts else None
        if m:
            size, word = parse_amount(m.group(1), "."), m.group(2)
            unit = "sq_ft" if word.startswith("sq") else _UNIT_OF[word]
            rest = part[:m.start()] + " " + part[m.end():]
        said = re.sub(r"\s+", " ", _FILLER.sub(" ", re.sub(r"[?!।.,]+(?=\s|$)", " ", rest))).strip(" ,-'")
        # A number before the thing is how many ("2 lamps"); after it, it is part of the name ("iPhone 15", "class 5").
        counted = _COUNT_WORD.sub(lambda n: _NUMBERS[n.group(1)], said, count=1) if _COUNT_WORD.match(said) else said
        c = _COUNT.match(counted)
        count = int(c.group(1)) if c else 0
        if qty == 1 and count and (count <= 500 or count % 50 == 0):
            said = counted[c.end():]
        else:
            c, count = None, 0
        boxed = bool(c and re.match(r"(?:box|can|jar|tin)[a-z]*\s", said) and _CONTAINER.match(said))  # "2 boxes of tiles" are not two tiles: the word stays as a detail
        if (c or m) and not boxed:
            said = _CONTAINER.sub("", said)
        said = re.sub(r"^(?:(?:for|of|with|in|on|at)\s+)+|(?:\s+(?:for|of|with|from|in|by|on|at))+$", "", said)
        words = [w for w in _words(_CONTAINER.sub("", said) if boxed else said) if w not in _QUIET]
        if not words:
            return None
        thing, used, maybe = self._match(words)
        if not thing and _TO_BUY.search(rest):  # "ac" may be a service or a new one, "new ac" is clear
            bought = self._match(["new", *words])
            if bought[0] and "new" in bought[1]:
                thing, used, maybe = bought
        sizes = thing.sizes if thing else []
        if not unit and thing and (by := _SOLD_BY.get(thing.unit)) and (n := by.search(said)) and int(n.group(1)):
            said = re.sub(r"\s+", " ", said[:n.start()] + " " + said[n.end():]).strip(" ,-") or said
            words = [w for w in _words(said) if w not in _QUIET]
            if thing.sizes[0] == "1" and thing.unit in ("person", "plate") and int(n.group(1)) <= 500:
                qty = int(n.group(1))
            else:
                size, unit = Decimal(n.group(1)), thing.unit
        if count and size is not None:  # "2 25 kg rice"
            qty = min(count, 500)
        elif count:
            packed = _CONTAINER.match(counted[c.end():])
            unit, each, sizes, qty = self.counted(thing, count, (packed.group(1) or packed.group(2)) if packed else "", bool(_TRAY.search(said)))
            size = Decimal(each)
        if unit == "g" and size and size >= 1000:
            unit, size = "kg", size / 1000
        if unit == "ml" and size and size >= 1000:
            unit, size = "litre", size / 1000
        plain = clean(said, 60)
        plain = plain[:1].upper() + plain[1:]
        if thing and size is not None and unit in ("kg", "g", "litre", "ml", "bag") and (thing.unit == "job" or thing.unit == "piece" and thing.theme not in ("grocery", "food", "farm")):
            # "clean my 1000 litre tank", "a 7 kg washing machine": how big the thing is, not how much of it.
            plain, unit, size = f"{plain}, {_plain(size)} {unit}", "", None
        unit_out = unit or (thing.unit if thing else "piece")
        if thing and unit_out not in (thing.unit, {"kg": "g", "litre": "ml"}.get(thing.unit)):
            sizes = []  # "cement 50 bags" fits the list; "1 litre paneer" does not: then the person's own measure counts
        if thing and thing.kind == "monthly" and unit_out != thing.unit:  # "1 litre of milk a day": paid by the month
            plain, unit_out, sizes, size = f"{plain}, {_plain(size)} {unit}", thing.unit, thing.sizes, None
        named = {w for t in _words(thing.title) for w in (t, t + "s")} if thing else set()
        extra = bool(thing) and (boxed or any(w not in named and (w not in used or w in _BRANDS or w not in self._same) for w in words) or any(ch.isdigit() for ch in plain) or bool(_BRAND_NAMES.search(plain.lower())))
        return {"code": thing.code if thing else None, "title": thing.title if thing else plain, "names": thing.names if thing else {},
                "details": plain if extra else "", "said": plain, "words_used": len(used), "asked_size": size is not None,
                "kind": thing.kind if thing else "goods", "theme": thing.theme if thing else maybe[0].theme if maybe else "home", "unit": unit_out,
                "size": _plain(size) if size is not None else (thing.sizes[0] if thing else "1"), "sizes": sizes, "qty": qty,
                "others": [{"code": t.code, "title": t.title, "names": t.names} for t in maybe]}

    def counted(self, thing: Thing | None, n: int, packed: str = "", tray: bool = False) -> tuple[str, str, list[str], int]:
        """(unit, size of one, sizes to choose, how many): together exactly the n that was said. "30 eggs" are 30 eggs, not 30 trays."""
        unit, sizes = (thing.unit, thing.sizes) if thing else ("piece", ["1"])
        if tray and unit == "dozen":
            return "piece", "30", [], min(n, 500)
        if unit == "dozen":
            return ("dozen", str(n // 12), sizes, 1) if n % 12 == 0 else ("piece", str(n), [], 1)
        if unit == "pack" and not packed and n > 6:  # 48 diapers are not 48 packs
            return "piece", str(n), [], 1
        if unit in _WEIGHED and thing.kind == "goods":  # "3 mangoes": nobody said how heavy
            one = "bottle" if packed.startswith("bottle") else "pack" if packed.startswith(("pack", "pkt")) else "piece"
            return (one, "1", [], n) if n <= 12 else (one, str(n), [], 1)
        if n > 500:
            return (unit if unit not in _WEIGHED + ("job", "month") else "piece"), str(n), sizes, 1
        if sizes[0] == "1":
            return unit, "1", sizes, n
        if str(n) in sizes:
            return unit, str(n), sizes, 1
        return (unit, "1", sizes, n) if "1" in sizes else (unit, str(n), sizes, 1)

    def _match(self, words: list[str]) -> tuple[Thing | None, set, list[Thing]]:
        """(the thing these words clearly name or None, the words that named it, things they may mean)."""
        have = set(words)
        spelled = {}
        for w in have:  # one wrong letter in a longer word is forgiven, if no known word is spelled like that
            if w not in self._phrases and len(w) >= 5 and not w.isdigit():
                near = {k: _similar(w, k) for k in self._phrases if abs(len(k) - len(w)) <= 1 and k[0] == w[0]}
                top = max(near.values(), default=0)
                spelled |= {k: w for k, v in near.items() if v >= 0.85 and v >= top - 0.07}  # "mashine" may be "machine" or "mahine"
        known_words = have | set(spelled)
        best: dict[str, tuple] = {}
        for w in known_words:
            for phrase, code, known in self._phrases.get(w, ()):
                if phrase <= known_words:
                    used = {spelled.get(p, p) for p in phrase}
                    left = [x for x in have if x not in used and x not in _HARMLESS and not x[0].isdigit()]
                    # "cement" with the brand "ultratech" is still one word that says what it is
                    rank = (max(1, len(phrase - _BRANDS)) - 0.6 * len(left) + 0.7 * known, sum(map(len, phrase)), -len(self.things[code].title), code)
                    if code not in best or rank > best[code][0]:
                        best[code] = (rank, used, left, known, len(phrase))
        order = sorted(best, key=lambda c: (round(best[c][0][0], 6), *best[c][0][1:]), reverse=True)
        maybe = [self.things[c] for c in order]
        for c in order:
            _, used, left, known, n = best[c]
            if not left or (known and n >= 2 and len(left) <= 2):
                t = self.things[c]
                return t, used, self._different(maybe, t)[:4]
        # A single word inside something else ("rice for my cat") is only offered as a question, and so is everything a
        # word alone could mean ("ac": a service or a new one?).
        maybe = [t for t in maybe if t.known or len(best[t.code][2]) < 2]
        wider = {c for w in have if len(w) > 1 for phrase, c, known in self._phrases.get(w, ()) if known and len(phrase) <= 3}
        named = lambda t: not have & set(_words(t.title))  # things with the word in their title first
        maybe = [t for t in maybe if best[t.code][1] <= have]
        maybe += sorted((t for c, t in self.things.items() if c in wider and t not in maybe), key=lambda t: (named(t), t.code))
        return None, set(), self._different(maybe, None)[:6]

    def _different(self, things: list[Thing], but: Thing | None) -> list[Thing]:
        out, seen = [], {norm(but.title), self.price_of.get(but.code)} if but else set()
        for t in things:
            if norm(t.title) not in seen and (not but or self.price_of.get(t.code) not in seen):
                seen.add(norm(t.title))
                out.append(t)
        return out

    def suggest(self, text: str, lang: str = "en", limit: int = 7) -> list[dict]:
        """Things whose name begins like this, for the box while typing. The hand-made list first."""
        t = norm(clean(text, 60))
        if len(t) < 2:
            return []
        hits = []
        for thing in self.things.values():
            for name in (thing.title, thing.names.get(lang, "")):
                n = norm(name)
                if n and (n.startswith(t) or f" {t}" in n):
                    hits.append((not thing.known, not n.startswith(t), len(n), thing))
                    break
        hits.sort(key=lambda h: h[:3])
        out, seen = [], set()
        for *_, thing in hits:
            if thing.title not in seen and self.allowed(thing.title):
                seen.add(thing.title)
                out.append({"code": thing.code, "title": thing.title, "names": thing.names, "theme": thing.theme})
        return out[:limit]


_SKIP = {"Cigarettes pack", "Fireworks", "Puppy", "Goat", "Cow", "Hen", "Coffin", "Funeral", "Used phone", "Nightclub entry", "Bank charges",
         "Loan processing fee", "Traffic fine", "Passport fee", "Credit card annual fee", "Money transfer fee", "Cheque bounce charge"}


def _names(item: Item) -> dict[str, str]:
    return {lang: names[0] for lang, names in item.names_by_lang.items() if names}


def kind_of(item: Item) -> str:
    if item.unit in ("month", "year"):
        return "monthly"
    return "goods" if item.line_kind in ("part", "consumable") else "service"


def _plain(d: Decimal) -> str:
    return format(d.normalize(), "f")


def _two_digits(v: float) -> int:
    """12,345 -> 12,000: a guide never looks more exact than it is."""
    n = round(v)
    if n < 100:
        return max(1, n)
    unit = 10 ** (len(str(n)) - 2)
    return round(n / unit) * unit


def _money(said: str, currency: str) -> tuple[str, int | None]:
    """(text without the money, the budget in smallest units)."""
    for pattern in (_MONEY_SIGN, _BUDGET):
        m = pattern.search(said)
        if m:
            groups = m.groups()
            number, thousand = next((groups[i], groups[i + 1]) for i in range(0, len(groups), 2) if groups[i])
            value = parse_amount(number.strip(" .,"), ".")
            if value:
                value = value * 1000 if thousand else value
                return _LIMIT.sub("", said[:m.start()].rstrip()) + " " + _LIMIT_AFTER.sub("", said[m.end():]), int(value * 10 ** exponent(currency))
    return said, None


def _when(said: str, now: int, tz_minutes: int) -> int | None:
    """When the person needs it, as the last moment shops may offer; None when they did not say."""
    m = _WHEN.search(said)
    if not m:
        return None
    word = m.group(1) or m.group(2)
    zone = timezone(timedelta(minutes=tz_minutes))
    local = datetime.fromtimestamp(now, zone)
    evening = local.replace(hour=20, minute=0, second=0, microsecond=0)
    if word in ("today", "tonight", "now", "immediately", "आज"):
        return now + 4 * _HOUR
    if word in ("tomorrow", "कल"):
        return max(now + 6 * _HOUR, int(evening.timestamp()))
    if word == "day after tomorrow":
        return int((evening + timedelta(days=1)).timestamp())
    if word in _DAYS or word == "weekend":
        ahead = (_DAYS.get(word, 5) - local.weekday()) % 7 or 7
        return max(now + 6 * _HOUR, int((evening + timedelta(days=ahead - 1)).timestamp()))  # the evening before that day
    return now + {"this week": 3, "next week": 6, "this month": 10}[word] * 24 * _HOUR
