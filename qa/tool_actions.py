"""Open a per-track tool as the user would; never reveal a hidden control by script."""
def choose_tool(page,label):
    trigger=page.get_by_role('button',name='更多字幕操作',exact=True)
    if page.locator('.tools-sheet').count():
        back=page.get_by_role('button',name='返回歌词工具',exact=True).or_(page.get_by_role('menuitem',name='返回歌词工具',exact=True))
        if back.count(): back.click()
    else: trigger.click()
    page.get_by_role('menuitem',name=label,exact=True).click()

def timing(page):
    if not page.get_by_role('dialog',name='歌词校时',exact=True).count(): choose_tool(page,'歌词校时')
    return page.locator('.folio-offset-value')
