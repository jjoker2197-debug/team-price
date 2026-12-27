"""The kinds of shops, and how OpenStreetMap marks them. The phone looks for the shops itself (web/js/shops-worker.js); tools/make_things.py and
tools/make_kinds.py write these lists into the files it reads.
"""

# Kind of shop -> how OpenStreetMap marks it. Names in data/needs.txt.
TAGS: dict[str, str] = {
    "ac": "craft=hvac shop=appliance shop=hvac", "repair": "shop=appliance craft=electronics_repair shop=repair craft=electrician",
    "heating": "craft=hvac craft=plumber shop=heating", "clean": "craft=cleaning office=cleaning shop=cleaning",
    "pest": "shop=pest_control craft=pest_control office=pest_control", "plumber": "craft=plumber shop=plumber shop=bathroom_furnishing",
    "electrician": "craft=electrician shop=electrical shop=lighting", "carpenter": "craft=carpenter craft=joiner",
    "painter": "craft=painter shop=paint", "garden": "craft=gardener shop=garden_centre", "nursery": "shop=garden_centre landuse=plant_nursery",
    "mover": "office=moving_company shop=moving shop=storage_rental", "locksmith": "craft=locksmith shop=locksmith",
    "hardware": "shop=hardware shop=doityourself", "security": "shop=security shop=electronics office=security",
    "roof": "craft=roofer craft=insulation", "laundry": "shop=laundry shop=dry_cleaning", "tailor": "shop=tailor craft=tailor craft=dressmaker",
    "homegoods": "shop=houseware shop=curtain shop=bed", "solar": "craft=solar shop=energy craft=photovoltaic", "builder": "craft=builder office=construction_company craft=stonemason craft=tiler",
    "carwash": "amenity=car_wash", "garage": "shop=car_repair", "motorcycle": "shop=motorcycle shop=motorcycle_repair", "bicycle": "shop=bicycle",
    "tyre": "shop=tyres shop=car_repair", "insurance": "office=insurance", "driving": "amenity=driving_school", "taxi": "amenity=taxi office=taxi amenity=car_rental",
    "grocer": "shop=supermarket shop=wholesale shop=convenience shop=general", "mill": "craft=grinding_mill shop=wholesale", "dairy": "shop=dairy shop=cheese",
    "veg": "shop=greengrocer shop=farm amenity=marketplace", "meat": "shop=butcher", "fish": "shop=seafood", "water": "shop=water shop=beverages",
    "restaurant": "amenity=restaurant craft=caterer", "pizza": "cuisine=pizza", "bakery": "shop=bakery shop=pastry", "sweets": "shop=confectionery shop=pastry",
    "baby": "shop=baby_goods amenity=pharmacy", "gas": "shop=gas", "fuel": "shop=fuel shop=gas", "wood": "shop=firewood shop=fuel",
    "energy": "office=energy_supplier shop=energy", "electronics": "shop=electronics shop=appliance", "hire": "shop=rental amenity=rental shop=tool_hire",
    "internet": "office=telecommunication shop=telecommunication", "phone": "shop=mobile_phone", "computer": "shop=computer", "furniture": "shop=furniture",
    "bed": "shop=bed", "building": "shop=trade shop=building_materials shop=doityourself", "tiles": "shop=tiles shop=flooring", "paint": "shop=paint",
    "books": "shop=books shop=stationery", "clothes": "shop=clothes shop=boutique shop=fabric", "shoes": "shop=shoes", "tuition": "amenity=prep_school amenity=language_school office=educational_institution",
    "dance": "amenity=music_school leisure=dance amenity=dancing_school", "toys": "shop=toys", "photo": "craft=photographer shop=photo", "caterer": "craft=caterer amenity=restaurant",
    "party": "shop=party shop=florist office=event_management", "beauty": "shop=beauty", "hair": "shop=hairdresser", "gym": "leisure=fitness_centre",
    "swim": "leisure=swimming_pool sport=swimming", "optician": "shop=optician", "lab": "healthcare=laboratory amenity=clinic", "dentist": "amenity=dentist healthcare=dentist", "printing": "shop=copyshop craft=printer shop=printing", "travel": "shop=travel_agency",
    "pet": "shop=pet shop=pet_grooming", "vet": "amenity=veterinary", "farm": "shop=agrarian shop=farm", "accountant": "office=accountant office=tax_advisor",
    "web": "office=it office=advertising_agency",
}
# For things outside the hand-made list: which shops fit the look.
BY_THEME = {"food": "restaurant bakery", "grocery": "grocer veg", "bike": "motorcycle bicycle", "car": "garage", "fuel": "gas fuel", "travel": "travel taxi",
            "hotel": "travel", "health": "optician", "electronics": "electronics phone computer", "appliance": "electronics repair", "home": "hardware homegoods",
            "build": "building hardware", "utility": "internet", "fashion": "clothes tailor", "beauty": "beauty hair", "jewellery": "clothes", "furniture": "furniture",
            "education": "books tuition", "event": "party caterer", "fun": "toys gym", "pets": "pet vet", "farm": "farm", "courier": "mover", "office": "printing computer", "rent": "builder"}
