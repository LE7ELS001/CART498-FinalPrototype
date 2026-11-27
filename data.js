export const areas = [
  { id:'westmount', name:'Westmount Park', distance:650, traffic:'High', facilities:['Power Outlet','Shelter'], photo:'park.png', point:[-73.5982,45.4813], address:'327 Av. Melville, Westmount, Quebec H3Z 2J7' },
  { id:'victoria', name:'Victoria Square', distance:1000, traffic:'Medium', facilities:['Shelter'], photo:'square.png', point:[-73.562,45.501], address:'Square Victoria, Montréal, Quebec' },
  { id:'saint-louis', name:'Square Saint-Louis', distance:1800, traffic:'Low', facilities:['Seating'], point:[-73.569,45.517], address:'Square Saint-Louis, Montréal, Quebec' },
];

areas[0].description = 'A leafy neighborhood park with open paths and a relaxed afternoon atmosphere.';
areas[0].rules = 'Keep paths clear and leave space for nearby residents.';
areas[0].activity = 'High foot traffic in this sample, especially after school and on weekend afternoons.';
areas[1].description = 'An open downtown square near transit, offices, and cafés.';
areas[1].rules = 'Avoid transit entrances and keep amplified sound considerate.';
areas[1].activity = 'Medium foot traffic in this sample, with busier lunchtime and commuting periods.';
areas.push({
  id:'mount-royal', name:'Mount-Royal Park', distance:1500, traffic:'Low',
  facilities:['Shelter'], photo:'../refine/mount-royal.png', point:[-73.5878,45.5048],
  address:'Mount-Royal Park, Montréal', restricted:true,
  description:'A quiet park setting with walking routes and shared recreation areas.',
  rules:'Guitar performances are not permitted in this area.',
  activity:'Low foot traffic in this sample. Visitors generally pass through rather than gather.'
});
export const performanceLocations = [areas[0],areas[1],areas[3]];

export const shows = [
  { id:'hubble', name:'Hubble-Lemaître', genre:'Guitar', time:'14:00 - 16:00', remaining:41, audience:23, distance:650, area:areas[0], photo:'guitar-cover', avatar:'guitar-avatar', track:'Starlight' },
  { id:'newton', name:'Isaac Newton', genre:'Keyboard', time:'21:00 - 21:30', remaining:20, audience:12, distance:350, area:areas[1], photo:'keyboard-cover', avatar:'keyboard-avatar', track:'Moonlight' },
  { id:'kepler', name:'Johannes Kepler', genre:'Saxophone', time:'21:00 - 21:30', remaining:10, audience:7, distance:350, area:areas[2], photo:'sax-cover', avatar:'sax-avatar', track:'Night Walk' },
];

export const categories = ['Guitar','Saxophone','Accordion','Keyboard'];
export const filterLabels = {
  audience:['Category','Time Left','Distance','Crowd Size'],
  performer:['Distance','Facilities','Foot Traffic','Show restricted locations']
};
export const distance = value => value < 1000 ? value + 'm' : value / 1000 + ' km';
const timeFormat=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'});
const dateFormat=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'});
export const clock = value => timeFormat.format(new Date(value));
export const day = value => dateFormat.format(new Date(value));

export const defaultFilters = () => ({categories:[],minTime:0,maxTime:0,distance:Infinity,crowds:[],facilities:[],traffic:[],restricted:false});
export const crowdLabel = count => count<10?'Small':count<30?'Medium':'Large';
export const filterSections = {
 audience:['Category','Time Left','Distance','Crowd Size'],
 performer:['Distance','Facilities','Foot Traffic','Show restricted locations']
};

export const distanceSteps = {audience:[250,500,750,1000,1500],performer:[250,500,750,1000,1500]};
export const timeSteps = [0,5,10,20,30];

// Normalized copies share one circular canvas and one outline across all contexts.
export const performerIconPath = (avatar,night=false) => "refine/performer-icon-"+avatar.replace("-avatar","")+(night?"-night":"")+".svg";
