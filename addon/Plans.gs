/**
 * One codebase, three plans. Features are switched by plan instead of
 * keeping separate Free / Pro / Ultimate copies of the script.
 */
const PLANS = Object.freeze({
  free:     { name: 'Free',     features: { maxBugs: 100,      bulkEdit: false, archive: false, reports: false } },
  pro:      { name: 'Pro',      features: { maxBugs: 5000,     bulkEdit: true,  archive: true,  reports: false } },
  ultimate: { name: 'Ultimate', features: { maxBugs: Infinity, bulkEdit: true,  archive: true,  reports: true  } }
});

/** Plan for the current user. Cached 6 h so the licence server is not called on every click. */
function getPlan() {
  const cache = CacheService.getUserCache();
  const cached = cache.get('plan');
  if (cached && PLANS[cached]) return PLANS[cached];

  let key = 'free';
  try {
    key = checkLicence_();                    // Licensing.gs
  } catch (err) {
    // Licence server down: use the last known plan instead of locking paying users out.
    key = PropertiesService.getUserProperties().getProperty('lastPlan') || 'free';
    console.warn('Licence check failed, using last known plan: ' + err);
  }
  if (!PLANS[key]) key = 'free';
  cache.put('plan', key, 6 * 60 * 60);
  PropertiesService.getUserProperties().setProperty('lastPlan', key);
  return PLANS[key];
}

function requireFeature_(feature) {
  const plan = getPlan();
  if (!plan.features[feature]) {
    throw new Error(`"${feature}" is not included in the ${plan.name} plan. Please upgrade.`);
  }
}

/** Call after a purchase so the sidebar picks up the new plan immediately. */
function refreshPlan() {
  CacheService.getUserCache().remove('plan');
  return getPlan().name;
}
