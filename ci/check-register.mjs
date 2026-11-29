import assert from 'node:assert/strict';

export async function checkRegister({ viewport, navigate, evaluate, waitFor, capture }) {
  const cards = () => evaluate('document.querySelectorAll("article").length');
  async function change(id, value) {
    await evaluate('(() => { const field = document.getElementById(' + JSON.stringify(id) + '); field.value = ' +
      JSON.stringify(value) + '; field.dispatchEvent(new Event(field.id === "sort" ? "change" : "input", { bubbles: true })); })()');
  }
  for (const [width,height,phone] of [[1280,800,false],[390,844,true]]) {
    await viewport(width,height,phone);
    await navigate();
    await waitFor('document.querySelectorAll("article").length === 27');
    assert.equal(await cards(),27);
    async function checkLayout() {
      assert.deepEqual(await evaluate('[innerWidth,innerHeight]'),[width,height]);
      assert(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'Horizontal overflow');
    }
    await checkLayout();
    assert(await evaluate('[...document.querySelectorAll("article")].every(a => a.querySelector(".shop").href.startsWith("https://") && a.querySelector(".source").textContent.includes("UTC"))'));
    if (!phone) await capture('1-register.png',width,height);
    await change('category','Keyboards');
    await change('store','Keychron');
    await change('discount','15');
    await change('search','MAGNETIC');
    assert(await cards() > 0 && await cards() < 27);
    assert(await evaluate('[...document.querySelectorAll("article")].every(a => a.querySelector(".category").textContent === "Keyboards" && a.querySelector(".shop").textContent.includes("Keychron") && /magnetic/i.test(a.querySelector("h3").textContent) && parseInt(a.querySelector(".off").textContent) >= 15)'));
    if (phone) await capture('3-phone-filter.png',width,height);
    await change('sort','price');
    const prices = await evaluate('[...document.querySelectorAll(".pricing b")].map(e => Number(e.textContent.slice(1)))');
    assert.deepEqual(prices, [...prices].sort((a,b) => a-b));
    await change('sort','saving');
    const savings = await evaluate('[...document.querySelectorAll(".assessment")].map(e => parseFloat(e.textContent.slice(1)))');
    assert.deepEqual(savings,[...savings].sort((a,b) => b-a));
    await change('search','No such product anywhere');
    await evaluate('document.querySelector(".empty button").click()');
    assert.equal(await cards(),27);
    await change('store','Satechi');
    await change('category','Charging');
    await checkLayout();
    assert(await cards() > 0);
    if (!phone) await capture('2-charging.png',width,height);
  }
}
