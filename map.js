// Adapted from Lab 7: proportional symbols with a time slider.
var map = L.map('map', {zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 2});
var alaska = L.map('alaska', {zoomControl:false, attributionControl:false, dragging:false,
    scrollWheelZoom:false, doubleClickZoom:false, touchZoom:false, boxZoom:false, keyboard:false, zoomSnap:0.25, minZoom:0}).setView([63,-153],1.5);
var hawaii = L.map('hawaii', {zoomControl:false, attributionControl:false, dragging:false,
    scrollWheelZoom:false, doubleClickZoom:false, touchZoom:false, boxZoom:false, keyboard:false, zoomSnap:0.25, minZoom:0}).setView([20.8,-157.5],4.25);
var stores = L.featureGroup();
var slider;
var currentYear;
var selectedLayer;
var initialBounds;
var normalSymbol = {fillColor:'#662f1d',color:'#fff8eb',weight:1.5,fillOpacity:.70};
var highlightSymbol = {fillColor:'#478b85',color:'#24364b',weight:2,fillOpacity:.92};

// A fixed scale across all years makes the changes visually comparable.
function processData(data) {
    var timestamps = [], min = Infinity, max = -Infinity;
    data.features.forEach(function(feature){
        var properties = feature.properties;
        for (var attribute in properties) {
            if (/^\d{4}$/.test(attribute)) {
                if (timestamps.indexOf(attribute) === -1) timestamps.push(attribute);
                var value = Number(properties[attribute]);
                min = Math.min(min,value);
                max = Math.max(max,value);
            }
        }
    });
    return {timestamps:timestamps.sort(),min:min,max:max};
}

function calcPropRadius(count) {
    var scaleFactor = Math.PI * 30 * 30 / info.max;
    var area = count * scaleFactor;
    return Math.sqrt(area / Math.PI);
}

function addStateBoundaries() {
    var boundaryStyle = {color:'#a98b6d',weight:1.05,fillColor:'#fffaef',fillOpacity:1};
    function add(target, filter){
        return L.geoJSON(stateBoundaries,{
            filter:filter,style:boundaryStyle,
            onEachFeature:function(feature,layer){
                layer.on('click',function(){selectState(feature.properties.STATEFP);});
            }
        }).addTo(target);
    }
    var lower48 = add(map,function(f){return !['02','15'].includes(f.properties.STATEFP);});
    // Unwrap Aleutian longitudes for the Alaska inset.
    var alaskaFeature = stateBoundaries.features.find(function(f){return f.properties.STATEFP==='02';});
    var corrected = JSON.parse(JSON.stringify(alaskaFeature));
    function unwrap(coords){
        if (typeof coords[0]==='number') {if(coords[0]>0)coords[0]-=360;}
        else coords.forEach(unwrap);
    }
    unwrap(corrected.geometry.coordinates);
    L.geoJSON(corrected,{style:boundaryStyle,onEachFeature:function(f,l){l.on('click',function(){selectState('02');});}}).addTo(alaska);
    add(hawaii,function(f){return f.properties.STATEFP==='15';});
    initialBounds = lower48.getBounds();
    map.attributionControl.addAttribution('State boundaries: U.S. Census Bureau');
    resetView();
}

function resetView(){
    map.fitBounds(initialBounds,{paddingTopLeft:[28,15],paddingBottomRight:[28,15],maxZoom:5});
}

function createPropSymbols(timestamps,geojson) {
    // Draw large circles first, so smaller neighboring circles remain selectable.
    var sorted = geojson.features.slice().sort(function(a,b){
        return Math.max.apply(null,timestamps.map(function(y){return b.properties[y];})) -
               Math.max.apply(null,timestamps.map(function(y){return a.properties[y];}));
    });
    sorted.forEach(function(feature){
        var p = feature.properties;
        var target = p.id==='02' ? alaska : p.id==='15' ? hawaii : map;
        var symbol = L.geoJSON(feature,{
            pointToLayer:function(f,latlng){
                return L.circleMarker(latlng,normalSymbol).on({
                    mouseover:function(){this.setStyle(highlightSymbol);},
                    mouseout:function(){if(this!==selectedLayer)this.setStyle(normalSymbol);},
                    click:function(){selectState(p.id);}
                });
            }
        }).addTo(target);
        symbol.eachLayer(function(layer){stores.addLayer(layer);});
    });
    updatePropSymbols(timestamps[0]);
}

function popupContent(props,timestamp) {
    return '<div class="popup-state">'+props.name+'</div>'+
           '<div class="popup-year">CENSUS YEAR: '+timestamp+'</div>'+
           '<div class="popup-count">'+Number(props[timestamp]).toLocaleString()+'</div>'+
           '<div class="popup-caption">Bookstore establishments</div>';
}

function updatePropSymbols(timestamp) {
    var total = 0;
    stores.eachLayer(function(layer){
        var props = layer.feature.properties;
        var count = Number(props[timestamp]);
        var radius = calcPropRadius(count);
        total += count;
        layer.setRadius(radius);

    });
    document.getElementById('total-count').textContent = total.toLocaleString();
    if(selectedLayer){
        statePopup.setContent(popupContent(selectedLayer.feature.properties,timestamp));
        if(!['02','15'].includes(selectedLayer.feature.properties.id)) statePopup.options.offset = new L.Point(0,-calcPropRadius(selectedLayer.feature.properties[timestamp]));
        statePopup.update();
    }
}

var statePopup = L.popup({autoPan:true,closeButton:true,offset:[0,0]});
map.on('popupclose',function(e){
    if(e.popup===statePopup && selectedLayer){
        selectedLayer.setStyle(normalSymbol);selectedLayer=null;document.getElementById('state-select').value='';
    }
});

function selectState(id){
    map.closePopup();
    if(selectedLayer) selectedLayer.setStyle(normalSymbol);
    selectedLayer=null;
    stores.eachLayer(function(layer){if(layer.feature.properties.id===id)selectedLayer=layer;});
    if(!selectedLayer) return;
    selectedLayer.setStyle(highlightSymbol);
    document.getElementById('state-select').value=id;
    if(id==='02'||id==='15'){
        // Show the detail in the large map so it isn't clipped in the small inset.
        statePopup.options.offset = new L.Point(0,0);
        statePopup.setLatLng(map.getCenter()).setContent(popupContent(selectedLayer.feature.properties,currentYear)).openOn(map);
    }else{
        if(!map.getBounds().pad(-0.08).contains(selectedLayer.getLatLng()))map.panTo(selectedLayer.getLatLng(),{animate:false});
        statePopup.options.offset = new L.Point(0,-calcPropRadius(selectedLayer.feature.properties[currentYear]));
        statePopup.setLatLng(selectedLayer.getLatLng()).setContent(popupContent(selectedLayer.feature.properties,currentYear)).openOn(map);
    }
}

function createSliderUI(timestamps) {
    slider = document.getElementById('year-slider');
    slider.max = timestamps.length - 1;
    slider.addEventListener('input',function(){showTimestamp(timestamps[Number(slider.value)]);});
    var ticks = document.getElementById('year-ticks');
    timestamps.forEach(function(year,index){
        var button = document.createElement('button');
        button.type='button'; button.textContent=year;
        button.addEventListener('click',function(){showTimestamp(year);});
        ticks.appendChild(button);
    });
}

function showTimestamp(timestamp) {
    currentYear=timestamp;
    slider.value=info.timestamps.indexOf(timestamp);
    slider.setAttribute('aria-valuetext',timestamp);
    updatePropSymbols(timestamp);
    document.querySelector('.temporal-legend').textContent = timestamp;
    document.querySelectorAll('#year-ticks button').forEach(function(button){
        button.classList.toggle('active',button.textContent===timestamp);
        if(button.textContent===timestamp)button.setAttribute('aria-current','true');
        else button.removeAttribute('aria-current');
    });
}

function createPlayButton(timestamps) {
    var speed=1700, timer=null;
    var button=document.querySelector('.play-button');
    function stopPlaying(){
        clearInterval(timer);timer=null;button.textContent='▶ Play';button.setAttribute('aria-label','Play time series');
    }
    button.addEventListener('click',function(){
        if(timer!==null){stopPlaying();return;}
        if(Number(slider.value)===timestamps.length-1)showTimestamp(timestamps[0]);
        button.textContent='Ⅱ Pause';button.setAttribute('aria-label','Pause time series');
        timer=setInterval(function(){
            var next=Number(slider.value)+1;
            if(next>=timestamps.length){stopPlaying();return;}
            showTimestamp(timestamps[next]);
            if(next===timestamps.length-1)stopPlaying();
        },speed);
    });
    slider.addEventListener('input',stopPlaying);
    document.querySelectorAll('#year-ticks button').forEach(function(tick){tick.addEventListener('click',stopPlaying);});
}

function createLegend() {
    var classes=[100,500,1500];
    var container=document.getElementById('legend-rows');
    classes.forEach(function(count){
        var row=document.createElement('div');row.className='legend-row';
        var circle=document.createElement('span');circle.className='legend-circle';
        var diameter=2*calcPropRadius(count);circle.style.width=diameter+'px';circle.style.height=diameter+'px';
        var label=document.createElement('span');label.textContent=count.toLocaleString();
        row.append(circle,label);container.appendChild(row);
    });
}

var info=processData(data);
currentYear=info.timestamps[0];
addStateBoundaries();
createPropSymbols(info.timestamps,data);
createSliderUI(info.timestamps);
createPlayButton(info.timestamps);
createLegend();
showTimestamp(currentYear);
var stateSelect=document.getElementById('state-select');
data.features.forEach(function(feature){
    var option=document.createElement('option');
    option.value=feature.properties.id;option.textContent=feature.properties.name;stateSelect.appendChild(option);
});
stateSelect.addEventListener('change',function(){if(this.value)selectState(this.value);else map.closePopup();});
document.getElementById('reset-map').addEventListener('click',function(){map.closePopup();resetView();});
var resizeTimer;
window.addEventListener('resize',function(){
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(function(){map.invalidateSize();alaska.invalidateSize();hawaii.invalidateSize();resetView();},150);
});
