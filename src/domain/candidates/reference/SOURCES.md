# Personal search reference data

**Industries.** The picker contains 2,125 official U.S. Census Bureau NAICS 2022 codes and titles, including 1,012 six-digit industries. The snapshot preserves the code and title columns, collapses whitespace, and omits the workbook’s footnote superscripts and change flags. Apollo People Search receives NAICS codes or exact Apollo industry labels through their documented filters. [U.S. Census Bureau NAICS](https://www.census.gov/naics/) · [Apollo People Search](https://docs.apollo.io/reference/people-api-search)

**Target roles.** The 45,791-title directory uses the O*NET® 31.0 database from the U.S. Department of Labor, Employment and Training Administration, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The product reuses the pinned public title snapshot already vetted for NetworkPilot. The snapshot combines the occupation and alternate title columns, normalizes whitespace, removes duplicate and invalid entries, and sorts the results. O*NET® is a trademark of USDOL/ETA. [O*NET database and license](https://www.onetcenter.org/database.html)

**Companies.** The December 2026 snapshot lists English labels for 9,585 U.S.-linked businesses, including 9,193 single, unambiguous website-host mappings from Wikidata. The query selects entities typed as businesses with a U.S. country statement and official website, excluding humans and entries with a recorded dissolution. The snapshot deduplicates labels and drops invalid or social hosts. Website suggestions are reference data and do not confer employer identity or trust. [Wikidata CC0 terms](https://www.wikidata.org/wiki/Wikidata:Copyright)

```sparql
SELECT ?item ?name ?site WHERE {
  ?item wdt:P31 wd:Q4830453; wdt:P17 wd:Q30; wdt:P856 ?site; rdfs:label ?name .
  FILTER(lang(?name) = "en")
  MINUS { ?item wdt:P576 ?dissolved . }
  MINUS { ?item wdt:P31 wd:Q5 . }
} ORDER BY ?item ?site LIMIT 10000
```
